// Local development database: a real Postgres (PGlite) on 127.0.0.1:5433, stored in ./.local-db.
// Usage: npm run db:local   (keep it running), then set DATABASE_URL as printed below.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const port = Number(process.env.LOCAL_DB_PORT ?? 5433);
const db = await PGlite.create(process.env.LOCAL_DB_DIR ?? "./.local-db");
const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 10 });
await server.start();
console.log(`Local Postgres ready. DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:${port}/postgres`);

const shutdown = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
