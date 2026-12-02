import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  throw new Error("TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required to apply migrations.");
}

const db = createClient({ url, authToken });
try {
  const migration = await readFile(new URL("../database/migrations/0002_api_rate_limits.sql", import.meta.url), "utf8");
  await db.executeMultiple(migration);
  console.log("Applied additive migration 0002_api_rate_limits.sql.");
} finally {
  db.close();
}
