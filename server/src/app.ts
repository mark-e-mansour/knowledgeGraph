import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import { cleanTopics } from "./domain/topics";
import { rankRelated } from "./domain/related";
import type { GraphRepository } from "./repository";

export type AppOptions = {
  repo: GraphRepository;
  /** Origin allowed to call the API from a browser. */
  corsOrigin: string;
  /** Error logger, injectable so tests stay quiet. */
  logError?: (error: unknown) => void;
};

export const MAX_TOPICS = 500;
export const MAX_TITLE_LENGTH = 200;

/** Parses a route parameter as a positive integer id, or returns null. */
export function parseId(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Validates a topics array from a request body. Returns cleaned topics or an error message. */
function validateTopics(topics: unknown): { topics: string[] } | { error: string } {
  if (!Array.isArray(topics)) return { error: "topics must be an array of strings" };
  if (topics.length > MAX_TOPICS) return { error: `topics must contain at most ${MAX_TOPICS} items` };

  const cleaned = cleanTopics(topics);
  if (cleaned.length === 0) return { error: "topics must contain at least 1 non-empty string" };
  if (cleaned.some((t) => t.length > MAX_TITLE_LENGTH)) {
    return { error: `each topic must be at most ${MAX_TITLE_LENGTH} characters` };
  }
  return { topics: cleaned };
}

/** Validates a graph name from a request body. Returns the trimmed name or null. */
function validateName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  return trimmed && trimmed.length <= MAX_TITLE_LENGTH ? trimmed : null;
}

export function createApp({ repo, corsOrigin, logError = console.error }: AppOptions) {
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  app.use(cors({ origin: corsOrigin }));

  app.get("/health", async (_req, res) => {
    const now = await repo.ping();
    res.json({ ok: true, now });
  });

  app.get("/graphs", async (_req, res) => {
    res.json({ graphs: await repo.listGraphs() });
  });

  app.post("/graphs", async (req, res) => {
    const name = validateName(req.body?.name);
    if (!name) return res.status(400).json({ error: "name is required" });

    const topics = validateTopics(req.body?.topics);
    if ("error" in topics) return res.status(400).json({ error: topics.error });

    const graphId = await repo.createGraph(name, topics.topics);
    res.status(201).json({ graphId });
  });

  app.get("/graphs/:graphId", async (req, res) => {
    const graphId = parseId(req.params.graphId);
    if (!graphId) return res.status(400).json({ error: "invalid graphId" });

    const graphData = await repo.getGraph(graphId);
    if (!graphData) return res.status(404).json({ error: "graph not found" });

    res.json({ graphData });
  });

  app.put("/graphs/:graphId", async (req, res) => {
    const graphId = parseId(req.params.graphId);
    if (!graphId) return res.status(400).json({ error: "invalid graphId" });

    const name = validateName(req.body?.name);
    if (!name) return res.status(400).json({ error: "name is required" });

    const graph = await repo.renameGraph(graphId, name);
    if (!graph) return res.status(404).json({ error: "graph not found" });

    res.json({ graph });
  });

  app.put("/graphs/:graphId/topics", async (req, res) => {
    const graphId = parseId(req.params.graphId);
    if (!graphId) return res.status(400).json({ error: "invalid graphId" });

    const topics = validateTopics(req.body?.topics);
    if ("error" in topics) return res.status(400).json({ error: topics.error });

    const updated = await repo.replaceTopics(graphId, topics.topics);
    if (!updated) return res.status(404).json({ error: "graph not found" });

    res.json({ graphId, topics: updated });
  });

  app.delete("/graphs/:graphId", async (req, res) => {
    const graphId = parseId(req.params.graphId);
    if (!graphId) return res.status(400).json({ error: "invalid graphId" });

    const deleted = await repo.deleteGraph(graphId);
    if (!deleted) return res.status(404).json({ error: "graph not found" });

    res.json({ graphId });
  });

  app.get("/graphs/:graphId/topics/:topicId/related", async (req, res) => {
    const graphId = parseId(req.params.graphId);
    const topicId = parseId(req.params.topicId);
    if (!graphId || !topicId) return res.status(400).json({ error: "invalid graphId or topicId" });

    const topic = await repo.getTopic(graphId, topicId);
    if (!topic) return res.status(404).json({ error: "topic not found in this graph" });

    const candidates = await repo.listTopicsOutsideGraph(graphId);
    res.json({ topic, related: rankRelated(topic.title, candidates) });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "not found" });
  });

  // Express 5 forwards rejected promises from async handlers here.
  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "request body must be valid JSON" });
    }
    if (error?.type === "entity.too.large") {
      return res.status(413).json({ error: "request body is too large" });
    }
    logError(error);
    res.status(500).json({ error: "internal server error" });
  };
  app.use(errorHandler);

  return app;
}
