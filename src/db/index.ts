import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

declare global {
  var __plDb: NodePgDatabase<typeof schema> | undefined;
}

function getDb(): NodePgDatabase<typeof schema> {
  if (globalThis.__plDb) return globalThis.__plDb;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Add the Neon integration in Vercel or set it in .env.local.");
  }
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  const pool = new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 10_000,
    ssl: isLocal ? false : { rejectUnauthorized: true },
  });
  pool.on("error", (err) => console.error("[db] idle client error:", err.message));
  globalThis.__plDb = drizzle(pool, { schema });
  return globalThis.__plDb;
}

// Lazy proxy so importing db during `next build` doesn't require DATABASE_URL.
export const db: NodePgDatabase<typeof schema> = new Proxy({} as NodePgDatabase<typeof schema>, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
export { schema };
