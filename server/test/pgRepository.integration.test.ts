import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createPgRepository } from "../src/pgRepository";

/**
 * Runs against a real Postgres database. Skipped unless TEST_DATABASE_URL is set,
 * so `npm test` works without a database. CI provides one as a service container.
 *
 * WARNING: this test drops and recreates the tables in the target database.
 */
const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("pgRepository (integration)", () => {
  let pool: Pool;
  let repo: ReturnType<typeof createPgRepository>;

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl });
    await pool.query("DROP TABLE IF EXISTS topics, graphs CASCADE");
    await pool.query(readFileSync(join(__dirname, "../sql/schema.sql"), "utf8"));
    repo = createPgRepository(pool);
  });

  beforeEach(async () => {
    await pool.query("TRUNCATE graphs, topics RESTART IDENTITY CASCADE");
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("creates a graph and returns its topics in insertion order", async () => {
    const graphId = await repo.createGraph("Marketing", ["SEO", "LLMs", "AI search"]);
    const graph = await repo.getGraph(graphId);

    expect(graph?.graph.name).toBe("Marketing");
    expect(graph?.nodes.map((n) => n.title)).toEqual(["SEO", "LLMs", "AI search"]);
  });

  it("replaces topics atomically", async () => {
    const graphId = await repo.createGraph("g", ["SEO", "LLMs"]);
    const topics = await repo.replaceTopics(graphId, ["AI", "Search"]);

    expect(topics?.map((t) => t.title)).toEqual(["AI", "Search"]);
    expect((await repo.getGraph(graphId))?.nodes.map((n) => n.title)).toEqual(["AI", "Search"]);
  });

  it("returns null when replacing topics of a missing graph", async () => {
    expect(await repo.replaceTopics(999, ["AI"])).toBeNull();
  });

  it("rolls back the graph insert if a topic insert fails", async () => {
    // A NUL byte is rejected by Postgres text columns, so the topic insert fails mid-transaction.
    await expect(repo.createGraph("broken", ["ok", "bad\u0000title"])).rejects.toThrow();
    expect(await repo.listGraphs()).toEqual([]);
  });

  it("renames, and returns null for a missing graph", async () => {
    const graphId = await repo.createGraph("Old", ["SEO"]);
    expect((await repo.renameGraph(graphId, "New"))?.name).toBe("New");
    expect(await repo.renameGraph(999, "New")).toBeNull();
  });

  it("cascades topic deletion when a graph is deleted", async () => {
    const graphId = await repo.createGraph("g", ["SEO"]);
    expect(await repo.deleteGraph(graphId)).toBe(true);
    expect(await repo.deleteGraph(graphId)).toBe(false);

    const { rows } = await pool.query("SELECT count(*)::int AS n FROM topics");
    expect(rows[0].n).toBe(0);
  });

  it("scopes topic lookups to their graph", async () => {
    const mine = await repo.createGraph("mine", ["SEO"]);
    const other = await repo.createGraph("other", ["LLMs", "AI"]);
    const [seo] = (await repo.getGraph(mine))!.nodes;

    expect(await repo.getTopic(mine, seo.id)).toEqual({ id: seo.id, title: "SEO" });
    expect(await repo.getTopic(other, seo.id)).toBeNull();

    const outside = await repo.listTopicsOutsideGraph(mine);
    expect(outside.map((t) => t.title).sort()).toEqual(["AI", "LLMs"]);
    expect(outside.every((t) => t.graph_id === other)).toBe(true);
  });
});
