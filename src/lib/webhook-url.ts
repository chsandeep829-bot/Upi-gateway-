import { isIP } from "node:net";

/**
 * Validates the syntactic destination of a merchant webhook.
 * Network-level DNS pinning/egress filtering must still be enforced by the
 * deployment platform to fully prevent DNS-rebinding SSRF.
 */
export function validatePublicWebhookUrl(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "";
  if (value.length > 2048) throw new Error("Webhook URL is too long.");

  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("Enter a valid webhook URL.");
  }

  if (url.protocol !== "https:") throw new Error("Webhook endpoints must use HTTPS.");
  if (url.username || url.password || url.hash) {
    throw new Error("Webhook URL cannot contain credentials or a fragment.");
  }
  if (url.port && url.port !== "443") {
    throw new Error("Webhook endpoints must use the standard HTTPS port (443).");
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || isIP(host) !== 0) {
    throw new Error("Webhook endpoints must use a public DNS hostname, not an IP address.");
  }

  const blockedNames = [
    "localhost", "metadata", "metadata.google.internal", "instance-data",
    "local", "internal", "home.arpa", "test", "invalid"
  ];
  if (!host.includes(".") || blockedNames.some(name => host === name || host.endsWith("." + name)) ||
      host.endsWith(".local") || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new Error("Use a public DNS hostname for your webhook endpoint.");
  }

  return url.toString();
}
