# Knowledge Graph Builder

Build graphs of topics, then click any topic to see how strongly it relates to topics in your other graphs.

![CI](https://github.com/mark-e-mansour/knowledgeGraph/actions/workflows/ci.yml/badge.svg)

🎥 [Demo video](https://youtu.be/RhB4RcTE2PY)

<!-- TODO: add a screenshot or GIF of the graph view here -->

## What it does

- Create a graph from a list of topics (one per line).
- Visualize it as an interactive force-directed graph.
- Click a topic to rank related topics across all your other graphs, with a score and a plain-language reason for each match.
- Rename graphs, replace their topics, or delete them.

## Architecture

```
client/  React 19 + TypeScript + Vite, react-force-graph-2d
server/  Node.js + Express 5 + TypeScript, PostgreSQL
```

The server is split into layers so the interesting logic can be tested without a database:

| Layer | Files | Responsibility |
|---|---|---|
| Domain | `src/domain/*.ts` | Pure functions: topic cleaning, similarity, ranking. No I/O. |
| Repository | `src/repository.ts`, `src/pgRepository.ts` | A `GraphRepository` interface and its Postgres implementation. |
| HTTP | `src/app.ts` | `createApp({ repo })`: validation, routing, error handling. |
| Entry point | `src/index.ts` | Reads config, wires the pool and app, handles graceful shutdown. |

Because `createApp` receives the repository as a dependency, the route tests run against an in-memory implementation in milliseconds, while a separate integration suite checks the real SQL against Postgres.

## How related topics are scored

When you click a topic, the server compares it with every topic in your other graphs.

**1. Similarity between two titles**, in the range 0 to 1, after ignoring case and spaces:

| Case | Score | Example |
|---|---|---|
| Identical | 1 | `Machine Learning` vs `machinelearning` |
| One contains the other | shorter length / longer length | `spider` vs `Spider Man` = 6/9 |
| Otherwise | shared prefix length / longer length | `marketing` vs `market share` = 6/11 |

**2. Grouping.** Matches are grouped by normalized title, so `SEO` appearing in three graphs becomes one result with 3 occurrences.

**3. Final score** = best similarity × occurrences. A topic that keeps recurring across your graphs ranks above a one-off partial match. Ties are broken by similarity, and the top 20 are returned.

### Trade-offs

- **Lexical, not semantic.** The similarity is cheap and fully explainable, but it does not understand meaning: `car` and `automobile` score 0. That was a deliberate first step; see the roadmap.
- **Scoring happens in the application.** Each request loads candidate topics from other graphs and ranks them in memory. That is simple and fast for personal use, but it grows linearly with the total number of topics. The path to scale is to filter candidates in the database first (for example with the `pg_trgm` trigram index) and rank only the shortlist.

## API

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness and database check |
| `GET` | `/graphs` | List graphs, newest first |
| `POST` | `/graphs` | Create a graph: `{ "name": string, "topics": string[] }` |
| `GET` | `/graphs/:graphId` | Graph with its topics |
| `PUT` | `/graphs/:graphId` | Rename: `{ "name": string }` |
| `PUT` | `/graphs/:graphId/topics` | Replace all topics: `{ "topics": string[] }` |
| `DELETE` | `/graphs/:graphId` | Delete a graph and its topics |
| `GET` | `/graphs/:graphId/topics/:topicId/related` | Ranked related topics from other graphs |

Errors are always JSON (`{ "error": string }`) with the right status: 400 for invalid input, 404 for missing resources, 413 for oversized bodies, and a generic 500 that never leaks internal details. Inputs are validated and bounded (up to 500 topics per graph, 200 characters per title).

## Running locally

**With Docker** (Postgres, API and client together):

```bash
git clone https://github.com/mark-e-mansour/knowledgeGraph
cd knowledgeGraph
docker compose up --build
```

- Client: http://localhost:5173
- API: http://localhost:4000

**Without Docker** (Node 24, see `.nvmrc`, plus a local Postgres):

```bash
# API
cd server
cp .env.example .env        # then set DATABASE_URL
psql "$DATABASE_URL" -f sql/schema.sql
npm install
npm run dev

# Client, in another terminal
cd client
npm install
npm run dev
```

Set `VITE_API_URL` when building the client to point it at a different API.

## Testing

```bash
cd server
npm test                    # unit and route tests, no database needed
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/knowledgeGraph_test npm test
                            # also runs the Postgres integration tests
```

- **Unit tests** cover similarity, topic cleaning and ranking, including symmetry and bounds.
- **Route tests** use `supertest` against an in-memory repository: validation, status codes, error handling and CORS.
- **Integration tests** run the real SQL against Postgres: batched inserts, transaction rollback, cascade deletes and graph scoping. They drop and recreate tables, so point them at a throwaway database.

CI runs all three on every push and pull request, against a Postgres service container, and also lints and builds the client and builds both Docker images.

## Roadmap

- **Semantic similarity.** Score topics with text embeddings (stored with `pgvector`) so related concepts match even when they share no letters, while keeping the lexical score as an explainable fallback.
- **Candidate filtering in the database**, as described under trade-offs.
- **Draw links in the graph** between related topics, weighted by score.

## License

[MIT](LICENSE)
