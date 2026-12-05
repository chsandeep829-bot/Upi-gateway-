import "server-only";

import { getTurso } from "@/lib/turso";

/** Fixed-window limit: 60 test API requests per key per UTC minute. */
export async function enforceTestApiRateLimit(apiKeyId: string) {
  const result = await getTurso().execute({
    sql: `INSERT INTO api_rate_limits (api_key_id, window_start, request_count)
          VALUES (?, (CAST(strftime('%s','now') AS INTEGER) / 60) * 60, 1)
          ON CONFLICT(api_key_id) DO UPDATE SET
            request_count = CASE
              WHEN api_rate_limits.window_start < excluded.window_start THEN 1
              ELSE api_rate_limits.request_count + 1
            END,
            window_start = excluded.window_start
          RETURNING request_count, window_start`,
    args: [apiKeyId]
  });
  const row = result.rows[0];
  if (!row) throw new Error("RATE_LIMIT_CHECK_FAILED");
  const count = Number(row.request_count);
  const windowStart = Number(row.window_start);
  return {
    allowed: count <= 60,
    limit: 60,
    remaining: Math.max(0, 60 - count),
    retryAfter: Math.max(1, windowStart + 60 - Math.floor(Date.now() / 1000))
  };
}


/** Fixed-window limit: 60 live API requests per key per UTC minute. */
export async function enforceLiveApiRateLimit(apiKeyId: string) {
  const result = await getTurso().execute({
    sql: `INSERT INTO api_rate_limits (api_key_id, window_start, request_count)
          VALUES (?, (CAST(strftime('%s','now') AS INTEGER) / 60) * 60, 1)
          ON CONFLICT(api_key_id) DO UPDATE SET
            request_count = CASE WHEN api_rate_limits.window_start < excluded.window_start THEN 1 ELSE api_rate_limits.request_count + 1 END,
            window_start = excluded.window_start
          RETURNING request_count, window_start`, args: [apiKeyId]
  });
  const row = result.rows[0];
  if (!row) throw new Error("RATE_LIMIT_CHECK_FAILED");
  const count = Number(row.request_count), windowStart = Number(row.window_start);
  return { allowed: count <= 60, limit: 60, remaining: Math.max(0, 60-count), retryAfter: Math.max(1, windowStart+60-Math.floor(Date.now()/1000)) };
}
