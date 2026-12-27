import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createApp, MAX_TOPICS } from "../src/app";
import { createInMemoryRepository } from "./inMemoryRepository";

let repo: ReturnType<typeof createInMemoryRepository>;
let app: ReturnType<typeof createApp>;
const logError = vi.fn();

beforeEach(() => {
  repo = createInMemoryRepository();
  logError.mockClear();
  app = createApp({ repo, corsOrigin: "http://localhost:5173", logError });
});

const createGraph = async (name: string, topics: string[]) => {
  const res = await request(app).post("/graphs").send({ name, topics });
  expect(res.status).toBe(201);
  return res.body.graphId as number;
};

describe("POST /graphs", () => {
  it("creates a graph with cleaned, de-duplicated topics", async () => {
    const graphId = await createGraph("  Marketing ", ["SEO", " seo ", "", "LLMs"]);

    const res = await request(app).get(`/graphs/${graphId}`);
    expect(res.body.graphData.graph.name).toBe("Marketing");
    expect(res.body.graphData.nodes.map((n: { title: string }) => n.title)).toEqual(["SEO", "LLMs"]);
  });

  it.each([
    [{ topics: ["SEO"] }, "name is required"],
    [{ name: "   ", topics: ["SEO"] }, "name is required"],
    [{ name: "x" }, "topics must be an array of strings"],
    [{ name: "x", topics: "SEO" }, "topics must be an array of strings"],
    [{ name: "x", topics: ["", "  "] }, "topics must contain at least 1 non-empty string"],
    [{ name: "x", topics: ["a".repeat(201)] }, "each topic must be at most 200 characters"],
  ])("rejects invalid body %j", async (body, error) => {
    const res = await request(app).post("/graphs").send(body);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error });
  });

  it("rejects too many topics", async () => {
    const topics = Array.from({ length: MAX_TOPICS + 1 }, (_, i) => `t${i}`);
    const res = await request(app).post("/graphs").send({ name: "x", topics });
    expect(res.status).toBe(400);
  });

  it("returns 400 for malformed JSON instead of a 500", async () => {
    const res = await request(app).post("/graphs").set("Content-Type", "application/json").send("{not json");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "request body must be valid JSON" });
  });
});

describe("GET /graphs/:graphId", () => {
  it.each(["abc", "0", "-1", "1.5"])("returns 400 for invalid id %s", async (id) => {
    const res = await request(app).get(`/graphs/${id}`);
    expect(res.status).toBe(400);
  });

  it("returns 404 for an unknown graph", async () => {
    const res = await request(app).get("/graphs/999");
    expect(res.status).toBe(404);
  });
});

describe("PUT /graphs/:graphId", () => {
  it("renames a graph", async () => {
    const graphId = await createGraph("Old", ["SEO"]);
    const res = await request(app).put(`/graphs/${graphId}`).send({ name: "New" });
    expect(res.status).toBe(200);
    expect(res.body.graph.name).toBe("New");
  });

  it("returns 404 for an unknown graph", async () => {
    const res = await request(app).put("/graphs/999").send({ name: "New" });
    expect(res.status).toBe(404);
  });
});

describe("PUT /graphs/:graphId/topics", () => {
  it("replaces all topics", async () => {
    const graphId = await createGraph("g", ["SEO", "LLMs"]);
    const res = await request(app).put(`/graphs/${graphId}/topics`).send({ topics: ["AI", "ai", "Search"] });

    expect(res.status).toBe(200);
    expect(res.body.topics.map((t: { title: string }) => t.title)).toEqual(["AI", "Search"]);
    expect(repo.topics.filter((t) => t.graph_id === graphId)).toHaveLength(2);
  });

  it("returns 404 for an unknown graph", async () => {
    const res = await request(app).put("/graphs/999/topics").send({ topics: ["AI"] });
    expect(res.status).toBe(404);
  });
});

describe("DELETE /graphs/:graphId", () => {
  it("deletes a graph and its topics", async () => {
    const graphId = await createGraph("g", ["SEO"]);
    const res = await request(app).delete(`/graphs/${graphId}`);

    expect(res.status).toBe(200);
    expect(repo.topics).toHaveLength(0);
    expect((await request(app).get(`/graphs/${graphId}`)).status).toBe(404);
  });

  it("returns 404 for an unknown graph", async () => {
    expect((await request(app).delete("/graphs/999")).status).toBe(404);
  });
});

describe("GET /graphs/:graphId/topics/:topicId/related", () => {
  it("ranks matching topics from other graphs only", async () => {
    const graphId = await createGraph("mine", ["SEO", "seo tools"]);
    await createGraph("a", ["SEO", "Marketing"]);
    await createGraph("b", ["seo"]);

    const { body } = await request(app).get(`/graphs/${graphId}`);
    const seoTopicId = body.graphData.nodes[0].id;

    const res = await request(app).get(`/graphs/${graphId}/topics/${seoTopicId}/related`);
    expect(res.status).toBe(200);
    expect(res.body.topic).toEqual({ id: seoTopicId, title: "SEO" });
    // "seo tools" lives in the same graph, so it must not appear.
    expect(res.body.related).toEqual([
      expect.objectContaining({ title: "SEO", occurrences: 2, score: 2 }),
    ]);
  });

  it("returns 404 when the topic belongs to another graph", async () => {
    const mine = await createGraph("mine", ["SEO"]);
    const other = await createGraph("other", ["LLMs"]);
    const { body } = await request(app).get(`/graphs/${other}`);

    const res = await request(app).get(`/graphs/${mine}/topics/${body.graphData.nodes[0].id}/related`);
    expect(res.status).toBe(404);
  });
});

describe("errors", () => {
  it("returns JSON 404 for unknown routes", async () => {
    const res = await request(app).get("/nope");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "not found" });
  });

  it("turns repository failures into a generic 500 without leaking details", async () => {
    repo.listGraphs = () => Promise.reject(new Error("connection refused at 10.0.0.5"));

    const res = await request(app).get("/graphs");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "internal server error" });
    expect(logError).toHaveBeenCalledOnce();
  });

  it("only allows the configured CORS origin", async () => {
    const res = await request(app).get("/graphs").set("Origin", "http://localhost:5173");
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
  });
});
