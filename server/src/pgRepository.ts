import type { Pool, PoolClient } from "pg";
import type { Graph, GraphRepository, Topic, TopicWithGraph } from "./repository";

/** Runs `fn` inside a transaction, rolling back on any error. */
async function withTransaction<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Inserts all topics in a single statement with unnest(), instead of one
 * INSERT per topic. One round trip regardless of how many topics there are.
 */
async function insertTopics(client: PoolClient, graphId: number, topics: readonly string[]): Promise<Topic[]> {
  const result = await client.query<Topic>(
    `INSERT INTO topics (graph_id, title)
     SELECT $1, t.title FROM unnest($2::text[]) WITH ORDINALITY AS t(title, ord)
     ORDER BY t.ord
     RETURNING id, title`,
    [graphId, topics],
  );
  // RETURNING order is not guaranteed; ids follow insertion order, so sort by id.
  return result.rows.sort((a, b) => a.id - b.id);
}

export function createPgRepository(pool: Pool): GraphRepository {
  return {
    async ping() {
      const result = await pool.query<{ now: Date }>("SELECT NOW() AS now");
      return result.rows[0].now;
    },

    async listGraphs() {
      const result = await pool.query<Graph>("SELECT id, name, created_at FROM graphs ORDER BY created_at DESC");
      return result.rows;
    },

    async getGraph(graphId) {
      const graph = await pool.query<Graph>("SELECT id, name, created_at FROM graphs WHERE id = $1", [graphId]);
      if (graph.rowCount === 0) return null;

      const nodes = await pool.query<Topic>("SELECT id, title FROM topics WHERE graph_id = $1 ORDER BY id ASC", [
        graphId,
      ]);
      return { graph: graph.rows[0], nodes: nodes.rows };
    },

    createGraph(name, topics) {
      return withTransaction(pool, async (client) => {
        const graph = await client.query<{ id: number }>("INSERT INTO graphs (name) VALUES ($1) RETURNING id", [name]);
        const graphId = graph.rows[0].id;
        await insertTopics(client, graphId, topics);
        return graphId;
      });
    },

    async renameGraph(graphId, name) {
      const result = await pool.query<Graph>(
        "UPDATE graphs SET name = $1 WHERE id = $2 RETURNING id, name, created_at",
        [name, graphId],
      );
      return result.rows[0] ?? null;
    },

    replaceTopics(graphId, topics) {
      return withTransaction(pool, async (client) => {
        // Lock the graph row so two concurrent replacements cannot interleave.
        const graph = await client.query("SELECT id FROM graphs WHERE id = $1 FOR UPDATE", [graphId]);
        if (graph.rowCount === 0) return null;

        await client.query("DELETE FROM topics WHERE graph_id = $1", [graphId]);
        return insertTopics(client, graphId, topics);
      });
    },

    async deleteGraph(graphId) {
      // Topics are removed by ON DELETE CASCADE.
      const result = await pool.query("DELETE FROM graphs WHERE id = $1", [graphId]);
      return (result.rowCount ?? 0) > 0;
    },

    async getTopic(graphId, topicId) {
      const result = await pool.query<Topic>("SELECT id, title FROM topics WHERE id = $1 AND graph_id = $2", [
        topicId,
        graphId,
      ]);
      return result.rows[0] ?? null;
    },

    async listTopicsOutsideGraph(graphId) {
      const result = await pool.query<TopicWithGraph>("SELECT id, graph_id, title FROM topics WHERE graph_id <> $1", [
        graphId,
      ]);
      return result.rows;
    },
  };
}
