import { readFile } from "node:fs/promises";
import { createClient } from "@libsql/client";

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken) {
  throw new Error("TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are required to apply migrations.");
}

const db = createClient({ url, authToken });
try {
  // Provision missing base tables/indexes before incremental migrations.
  const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
  await db.executeMultiple(schema);
  await db.execute(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`);

  const appliedResult = await db.execute("SELECT name FROM schema_migrations");
  const applied = new Set(appliedResult.rows.map((row) => String(row.name)));
  const migrations = [
    "0002_api_rate_limits.sql",
    "0003_upi_gateway_key_prefix.sql",
    "0004_merchant_upi_details.sql",
    "0005_disable_webhooks_until_delivery.sql",
    "0006_payment_links.sql",
    "002_notification_listener.sql",
    "0007_notification_webhooks.sql",
    "0008_notification_device_pairing.sql",
    "0009_notification_pairing_rate_limits.sql",
    "0010_notification_reconciliation.sql",
    "0011_android_generated_device_pairing.sql",
    "0012_telegram_alert_destinations.sql",
    "0013_free_plan_usage.sql",
    "014_notification_test_events.sql",
    "0011_macrodroid_integration.sql",
    "0015_mivopay_provider.sql",
    "0016_remove_mivopay_checkout.sql",
    "0017_remove_notification_features.sql",
    "0018_subscription_plans.sql",
    "0019_upi_order_reconciliation.sql",
    "0020_payment_integrity.sql",
    "0021_macrodroid_device_secrets.sql",
    "0022_macrodroid_forwarded_events.sql",
    "0023_signed_webhook_intake.sql",
    "0024_merchant_webhook_destinations.sql",
    "0025_macrodroid_phonepe_source.sql",
    "0026_forwarder_payment_sources.sql",
    "0027_admin_contributions.sql",
    "0028_webhook_delivery_queue.sql",
    "0029_merchant_bank_accounts.sql"
  ];

  for (const filename of migrations) {
    if (applied.has(filename)) {
      console.log(`Skipping already applied migration ${filename}.`);
      continue;
    }
    const migration = await readFile(new URL(`../database/migrations/${filename}`, import.meta.url), "utf8");
    await db.executeMultiple(migration);
    await db.execute({
      sql: "INSERT OR IGNORE INTO schema_migrations (name) VALUES (?)",
      args: [filename]
    });
    console.log(`Applied migration ${filename}.`);
  }
} finally {
  db.close();
}
