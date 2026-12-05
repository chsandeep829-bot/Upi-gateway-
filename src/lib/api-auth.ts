import "server-only";
import { getTurso } from "@/lib/turso";
import { verifyApiKey } from "@/lib/crypto";

export async function authenticateTestApiKey(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer (UPI_GATEWAY_TEST_[A-Za-z0-9_-]{30,80})$/);
  if (!match) throw new Error("UNAUTHORIZED");
  const rawKey = match[1];
  const prefix = rawKey.slice(0, 24);
  const result = await getTurso().execute({
    sql: "SELECT id,merchant_uid,key_hash FROM api_keys WHERE key_prefix=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')) LIMIT 5",
    args: [prefix]
  });
  for (const row of result.rows) {
    if (verifyApiKey(rawKey, String(row.key_hash))) {
      await getTurso().execute({
        sql: "UPDATE api_keys SET last_used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
        args: [String(row.id)]
      });
      return { merchantUid: String(row.merchant_uid), apiKeyId: String(row.id) };
    }
  }
  throw new Error("UNAUTHORIZED");
}


/** Authenticates a separately scoped live API key. */
export async function authenticateLiveApiKey(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer (UPI_GATEWAY_LIVE_[A-Za-z0-9_-]{30,80})$/);
  if (!match) throw new Error("UNAUTHORIZED");
  const rawKey = match[1];
  const prefix = rawKey.slice(0, 24);
  const result = await getTurso().execute({
    sql: "SELECT id,merchant_uid,key_hash FROM api_keys WHERE key_prefix=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')) LIMIT 5",
    args: [prefix]
  });
  for (const row of result.rows) {
    if (verifyApiKey(rawKey, String(row.key_hash))) {
      await getTurso().execute({
        sql: "UPDATE api_keys SET last_used_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
        args: [String(row.id)]
      });
      return { merchantUid: String(row.merchant_uid), apiKeyId: String(row.id) };
    }
  }
  throw new Error("UNAUTHORIZED");
}
