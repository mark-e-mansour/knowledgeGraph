import "dotenv/config";
import { Pool } from "pg";
import { createApp } from "./app";
import { createPgRepository } from "./pgRepository";

const port = Number(process.env.PORT) || 4000;
const corsOrigin = process.env.CORS_ORIGIN || "http://localhost:5173";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
  process.exit(1);
}

// One pool for the whole process: opening a connection per request is slow
// and can exhaust the database's connection limit.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const app = createApp({ repo: createPgRepository(pool), corsOrigin });

const server = app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});

// Stop accepting connections, let in-flight requests finish, then close the pool.
function shutdown(signal: string): void {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
