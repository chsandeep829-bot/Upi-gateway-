import "server-only";
import { randomUUID } from "node:crypto";
import { getTurso } from "@/lib/turso";

export async function recordAuditEvent(merchantUid: string, actorUid: string, eventType: string, metadata: Record<string, unknown> = {}) {
  try {
    await getTurso().execute({
      sql: "INSERT INTO audit_events (id, merchant_uid, event_type, actor_uid, metadata_json) VALUES (?, ?, ?, ?, ?)",
      args: [randomUUID(), merchantUid, eventType.slice(0, 80), actorUid, JSON.stringify(metadata).slice(0, 2000)]
    });
  } catch (error) {
    console.error("Audit event could not be recorded:", error);
  }
}
