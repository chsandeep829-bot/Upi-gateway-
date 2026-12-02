import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  throw new Error("TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required to apply migrations.");
}

const db = createClient({ url, authToken });
try {
  const migrations = [
    "0002_api_rate_limits.sql",
    "0003_upi_gateway_key_prefix.sql"
  ];
  for (const filename of migrations) {
    const migration = await readFile(new URL(`../database/migrations/${filename}`, import.meta.url), "utf8");
    await db.executeMultiple(migration);
    console.log(`Applied migration ${filename}.`);
  }
} finally {
  db.close();
}
