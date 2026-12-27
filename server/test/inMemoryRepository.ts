import type { Graph, GraphRepository, Topic, TopicWithGraph } from "../src/repository";

/** In-memory GraphRepository for route tests. Mirrors the Postgres behavior, including cascade delete. */
export function createInMemoryRepository(): GraphRepository & { topics: TopicWithGraph[] } {
  const graphs: Graph[] = [];
  const topics: TopicWithGraph[] = [];
  let nextGraphId = 1;
  let nextTopicId = 1;

  const addTopics = (graphId: number, titles: readonly string[]): Topic[] =>
    titles.map((title) => {
      const topic = { id: nextTopicId++, graph_id: graphId, title };
      topics.push(topic);
      return { id: topic.id, title };
    });

  const removeTopicsOf = (graphId: number) => {
    for (let i = topics.length - 1; i >= 0; i--) if (topics[i].graph_id === graphId) topics.splice(i, 1);
  };

  return {
    topics,
    async ping() {
      return new Date();
    },
    async listGraphs() {
      return [...graphs].reverse();
    },
    async getGraph(graphId) {
      const graph = graphs.find((g) => g.id === graphId);
      if (!graph) return null;
      const nodes = topics.filter((t) => t.graph_id === graphId).map(({ id, title }) => ({ id, title }));
      return { graph, nodes };
    },
    async createGraph(name, titles) {
      const graph = { id: nextGraphId++, name, created_at: new Date().toISOString() };
      graphs.push(graph);
      addTopics(graph.id, titles);
      return graph.id;
    },
    async renameGraph(graphId, name) {
      const graph = graphs.find((g) => g.id === graphId);
      if (!graph) return null;
      graph.name = name;
      return graph;
    },
    async replaceTopics(graphId, titles) {
      if (!graphs.some((g) => g.id === graphId)) return null;
      removeTopicsOf(graphId);
      return addTopics(graphId, titles);
    },
    async deleteGraph(graphId) {
      const index = graphs.findIndex((g) => g.id === graphId);
      if (index === -1) return false;
      graphs.splice(index, 1);
      removeTopicsOf(graphId);
      return true;
    },
    async getTopic(graphId, topicId) {
      const topic = topics.find((t) => t.id === topicId && t.graph_id === graphId);
      return topic ? { id: topic.id, title: topic.title } : null;
    },
    async listTopicsOutsideGraph(graphId) {
      return topics.filter((t) => t.graph_id !== graphId);
    },
  };
}
