package com.upigateway.forwarder

import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.Executors
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest

/** Incoming notification text is inspected locally only; it is never forwarded. */
class UpiNotificationListener : NotificationListenerService() {
    private val worker = Executors.newSingleThreadExecutor()

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val config = SecureConfig.load(this)
        if (!config.optBoolean("connected", false)) return
        val providers = config.optJSONArray("providers") ?: return
        if ((0 until providers.length()).none { providers.optString(it) == sbn.packageName }) return

        val age = System.currentTimeMillis() - sbn.postTime
        if (age < 0 || age > 5 * 60 * 1000L) return

        val extras = sbn.notification.extras
        val title = extras.getCharSequence("android.title")?.toString().orEmpty()
        val text = extras.getCharSequence("android.text")?.toString().orEmpty()
        val big = extras.getCharSequence("android.bigText")?.toString().orEmpty()
        val localText = listOf(title, text, big).filter { it.isNotBlank() }.distinct().joinToString(" ")
        if (localText.isBlank() || isOtp(localText) || !isIncomingCredit(localText)) return

        val digest = MessageDigest.getInstance("SHA-256")
            .digest((sbn.packageName + "|" + sbn.postTime + "|" + localText).toByteArray())
            .joinToString("") { "%02x".format(it) }
        val prefs = getSharedPreferences("upi_forwarder_review_prompts", MODE_PRIVATE)
        val seen = prefs.getStringSet("prompt_hashes", emptySet())?.toMutableSet() ?: mutableSetOf()
        if (digest in seen) return
        seen.add(digest)
        prefs.edit().putStringSet("prompt_hashes", seen.toList().takeLast(200).toSet()).apply()

        val appName = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
        } catch (_: Exception) { sbn.packageName }

        // Background-only mode: never launch or foreground the payment app.
        // Forward only the notification fields actually exposed by Android.
        val utr = Regex("""\\b(?:UTR|RRN|UPI\\s*REF(?:ERENCE)?)\\s*[:#-]?\\s*([A-Z0-9-]{8,30})\\b""", RegexOption.IGNORE_CASE)
            .find(localText)?.groupValues?.get(1)?.uppercase().orEmpty()
        val amount = Regex("""(?:₹|INR\\s*|Rs\\.?\\s*)([0-9][0-9,]*(?:\\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE)
            .find(localText)?.groupValues?.get(1)?.replace(",", "").orEmpty()
        val orderId = Regex("""\\b(?:order\\s*(?:id|no|number|ref)|merchant\\s*order\\s*id)\\s*[:#-]?\\s*([A-Z0-9_-]{5,40})\\b""", RegexOption.IGNORE_CASE)
            .find(localText)?.groupValues?.get(1).orEmpty()
        val status = Regex("""\\b(successful|completed|success|pending|failed)\\b""", RegexOption.IGNORE_CASE)
            .find(localText)?.value?.uppercase().orEmpty()
        val details = JSONObject()
            .put("schema_version", 1)
            .put("order_id", orderId)
            .put("utr", utr)
            .put("amount", amount)
            .put("currency", "INR")
            .put("transaction_status", status)
            .put("upi_app", appName)
            .put("package_name", sbn.packageName)
            .put("notification_title", title)
            .put("notification_text", text)
            .put("notification_big_text", big)
            .put("captured_at", Instant.now().toString())
        val payload = JSONObject()
            .put("source", providerSource(sbn.packageName))
            .put("app", appName)
            .put("sender", sbn.packageName)
            .put("title", "Incoming UPI payment notification")
            .put("message", details.toString())
            .put("order_id", orderId)
            .put("utr", utr)
            .put("amount", amount)
            .put("transaction_status", status)
            .put("received_at", Instant.now().toString())
            .put("event_type", "background_upi_notification")
        ForwarderLog.add(this, "received", appName,
            "Incoming payment notification captured in background. UTR " + if (utr.isBlank()) "not exposed by notification" else utr)
        val token = config.optString("deviceToken")
        val endpoint = config.optString("endpoint")
        if (token.length !in 40..200 || !endpoint.startsWith("https://")) {
            ForwarderLog.add(this, "error", appName, "Gateway configuration is incomplete; background event not sent.")
            return
        }
        worker.execute {
            val archiveUrl = endpoint
                .replace(Regex("/api/macrodroid/notification/?$"), "/api/macrodroid/events")
                .replace(Regex("/api/macrodroid/events/?$"), "/api/macrodroid/events")
            val result = GatewayForwarder.postDetailed(archiveUrl, token, payload)
            ForwarderLog.add(this, if (result.ok) "forwarded" else "error", appName,
                "HTTP " + result.statusCode + ": " + result.response)
        }
    }

    private fun providerSource(pkg: String): String = when (pkg) {
        "com.google.android.apps.nbu.paisa.user" -> "google_pay"
        "com.phonepe.app" -> "phonepe"
        "net.one97.paytm" -> "paytm"
        "in.org.npci.upiapp" -> "bhim"
        else -> "other"
    }

    override fun onDestroy() {
        worker.shutdown()
        super.onDestroy()
    }

    private fun isIncomingCredit(value: String): Boolean = Regex(
        "\\b(received|credited|you got|money received|payment received|upi credit|cashback received)\\b",
        RegexOption.IGNORE_CASE
    ).containsMatchIn(value)

    private fun isOtp(value: String) = Regex(
        "\\b(otp|one[- ]time password|verification code|security code|login code|passcode)\\b",
        RegexOption.IGNORE_CASE
    ).containsMatchIn(value)
}
