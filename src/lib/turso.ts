import "server-only";

import { createClient } from "@libsql/client";

let client: ReturnType<typeof createClient> | null = null;

export function getTurso() {
  if (client) return client;
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!url || !authToken) throw new Error("Turso is not configured. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");
  client = createClient({ url, authToken });
  return client;
}
