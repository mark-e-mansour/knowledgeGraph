export type Graph = { id: number; name: string; created_at: Date | string };
export type Topic = { id: number; title: string };
export type TopicWithGraph = Topic & { graph_id: number };

/**
 * Persistence boundary for the API. Route handlers depend only on this
 * interface, so they can be tested against an in-memory implementation
 * without a database.
 */
export interface GraphRepository {
  ping(): Promise<Date>;
  listGraphs(): Promise<Graph[]>;
  getGraph(graphId: number): Promise<{ graph: Graph; nodes: Topic[] } | null>;
  /** Creates a graph with its topics in one transaction and returns the new id. */
  createGraph(name: string, topics: readonly string[]): Promise<number>;
  renameGraph(graphId: number, name: string): Promise<Graph | null>;
  /** Replaces all topics of a graph atomically. Returns null if the graph does not exist. */
  replaceTopics(graphId: number, topics: readonly string[]): Promise<Topic[] | null>;
  deleteGraph(graphId: number): Promise<boolean>;
  getTopic(graphId: number, topicId: number): Promise<Topic | null>;
  /** All topics that belong to graphs other than `graphId`. */
  listTopicsOutsideGraph(graphId: number): Promise<TopicWithGraph[]>;
}
