package com.upigateway.forwarder

import android.app.ActivityOptions
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.security.MessageDigest
import java.time.Instant
import java.util.concurrent.Executors

/** Captures notification-exposed payment data and attempts the provider's original notification action when UTR is absent. */
class UpiNotificationListener : NotificationListenerService() {
    private val worker = Executors.newSingleThreadExecutor()
    private val reviewChannel = "upi_transaction_review"

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val config = SecureConfig.load(this)
        if (!config.optBoolean("connected", false)) return
        val providers = config.optJSONArray("providers") ?: return
        if ((0 until providers.length()).none { providers.optString(it) == sbn.packageName }) return

        val age = System.currentTimeMillis() - sbn.postTime
        if (age < 0 || age > 5 * 60 * 1000L) return

        val extras = sbn.notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val big = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString().orEmpty()
        val extraParts = mutableListOf<String>()
        extraParts.addAll(listOf(title, text, big))
        listOf(
            Notification.EXTRA_SUB_TEXT,
            Notification.EXTRA_SUMMARY_TEXT,
            Notification.EXTRA_INFO_TEXT,
            Notification.EXTRA_TITLE_BIG
        ).forEach { key -> extras.getCharSequence(key)?.toString()?.let(extraParts::add) }
        extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.forEach { extraParts.add(it.toString()) }
        // Some providers put expanded notification fields in additional CharSequence extras.
        extras.keySet().forEach { key ->
            val value = extras.get(key)
            if (value is CharSequence) extraParts.add(value.toString())
            if (value is Array<*>) value.filterIsInstance<CharSequence>().forEach { extraParts.add(it.toString()) }
        }
        val localText = extraParts.filter { it.isNotBlank() }.distinct().joinToString(" ").take(5000)
        if (localText.isBlank() || isOtp(localText) || !isIncomingCredit(localText)) return

        val digest = MessageDigest.getInstance("SHA-256")
            .digest((sbn.packageName + "|" + sbn.postTime + "|" + localText).toByteArray())
            .joinToString("") { "%02x".format(it) }
        val prefs = getSharedPreferences("upi_forwarder_review_prompts", MODE_PRIVATE)
        val seen = prefs.getStringSet("prompt_hashes", emptySet())?.toMutableSet() ?: mutableSetOf()
        if (digest in seen) return
        seen.add(digest)
        prefs.edit().putStringSet("prompt_hashes", seen.toList().takeLast(200).toSet()).apply()

        val appName = appLabel(sbn.packageName)
        val utr = Regex("""\b(?:UTR|RRN|UPI\s*REF(?:ERENCE)?|REFERENCE\s*(?:NO|NUMBER))\s*[:#-]?\s*([A-Z0-9-]{8,30})\b""", RegexOption.IGNORE_CASE)
            .find(localText)?.groupValues?.get(1)?.uppercase().orEmpty()
        val paidYouText = Regex("""\bpaid\s+you\b([\s\S]{0,240})""", RegexOption.IGNORE_CASE)
            .find(localText)?.groupValues?.get(1).orEmpty()
        val amountPattern = Regex("""(?:₹|INR\s*|Rs\.?\s*)([0-9][0-9,]*(?:\.[0-9]{1,2})?)""", RegexOption.IGNORE_CASE)
        val amount = (amountPattern.find(paidYouText) ?: amountPattern.find(localText))
            ?.groupValues?.get(1)?.replace(",", "").orEmpty()
        val orderId = Regex("""\b(?:order(?:\s*(?:id|no|number|ref))?|merchant\s*order\s*id)\s*[:#-]?\s*([A-Z0-9_-]{5,40})\b""", RegexOption.IGNORE_CASE)
            .find(localText)?.groupValues?.get(1).orEmpty()
        val status = Regex("""\b(successful|completed|success|pending|failed)\b""", RegexOption.IGNORE_CASE)
            .find(localText)?.value?.uppercase().orEmpty()
        val capturedAt = Instant.now().toString()
        val details = JSONObject()
            .put("schema_version", 2)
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
            .put("notification_all_text", localText)
            .put("notification_post_time", sbn.postTime)
            .put("captured_at", capturedAt)
        val payload = JSONObject()
            .put("source", providerSource(sbn.packageName))
            .put("app", appName)
            .put("sender", sbn.packageName)
            .put("title", title.ifBlank { "Incoming UPI payment notification" })
            .put("message", details.toString())
            .put("order_id", orderId)
            .put("utr", utr)
            .put("amount", amount)
            .put("transaction_status", status)
            .put("received_at", capturedAt)
            .put("event_type", "background_upi_notification")

        ForwarderLog.add(this, "received", appName,
            "Captured notification payload: " + payload.toString())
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
                "HTTP " + result.statusCode + ": " + result.response + "\nPayload: " + payload.toString())
        }

        // Arm the visible-screen reader, then try the provider's original notification action.
        // Android may block this background launch; show a fallback notification if it fails.
        if (utr.isBlank()) {
            armReview(sbn.packageName, amount, orderId)
            val originalAction = sbn.notification.contentIntent
            val opened = if (originalAction != null) {
                try {
                    if (Build.VERSION.SDK_INT >= 34) {
                        val options = ActivityOptions.makeBasic()
                            .setPendingIntentBackgroundActivityStartMode(
                                ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED
                            )
                        originalAction.send(this, 0, null, null, null, null, options.toBundle())
                    } else {
                        originalAction.send()
                    }
                    true
                } catch (_: PendingIntent.CanceledException) {
                    false
                } catch (_: SecurityException) {
                    false
                }
            } else false
            if (!opened) {
                postHistoryReview(sbn.packageName, appName, amount, orderId, sbn.id, null)
            } else {
                ForwarderLog.add(this, "received", appName,
                    "Automatically invoked the original payment-notification action; Accessibility is waiting for visible transaction details.")
            }
        }
    }

    private fun armReview(pkg: String, amount: String, orderId: String) {
        val now = System.currentTimeMillis()
        getSharedPreferences("upi_history_navigation", MODE_PRIVATE).edit()
            .putString("review_package", pkg)
            .putLong("review_until", now + 10 * 60 * 1000L)
            .putString("pending_package", pkg)
            .putLong("requested_at", now)
            .putString("pending_order_id", orderId)
            .putString("pending_amount", amount)
            .remove("detail_opened_amount")
            .apply()
    }

    private fun postHistoryReview(
        pkg: String,
        appName: String,
        amount: String,
        orderId: String,
        notificationId: Int,
        originalContentIntent: PendingIntent?
    ) {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(reviewChannel, "UPI transaction review", NotificationManager.IMPORTANCE_DEFAULT)
                    .apply { description = "A shortcut to open the original payment notification and inspect its visible transaction details." }
            )
        }

        // Keep Accessibility armed if Android denied the automatic launch attempt.
        armReview(pkg, amount, orderId)

        val fallbackIntent = Intent(this, MainActivity::class.java)
            .setAction("com.upigateway.forwarder.REVIEW_TRANSACTION")
            .putExtra("review_package", pkg)
            .putExtra("review_amount", amount)
            .putExtra("review_order_id", orderId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val requestCode = (pkg + notificationId + System.currentTimeMillis()).hashCode()
        val fallbackPending = PendingIntent.getActivity(
            this, requestCode, fallbackIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        // Reuse the UPI app's own notification PendingIntent so tapping our alert follows
        // the same deep link/screen as tapping the original payment notification.
        val openPaymentIntent = originalContentIntent ?: fallbackPending
        val notification = Notification.Builder(this, reviewChannel)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Payment received — transaction reference needed")
            .setContentText("Automatic opening was blocked. Tap to review the payment details.")
            .setStyle(Notification.BigTextStyle().bigText(
                if (originalContentIntent != null) {
                    "Tap to open the same screen that the original $appName payment notification opens. Accessibility will read visible transaction details; it will not enter a PIN or initiate a payment."
                } else {
                    "The original notification did not provide an open action. Tap to open $appName and inspect its visible transaction history. Accessibility will not enter a PIN or initiate a payment."
                }
            ))
            .setContentIntent(openPaymentIntent)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_STATUS)
            .addAction(
                Notification.Action.Builder(
                    Icon.createWithResource(this, android.R.drawable.ic_menu_view),
                    "Open payment details",
                    openPaymentIntent
                ).build()
            )
            .build()
        try {
            manager.notify(requestCode, notification)
        } catch (_: SecurityException) {
            ForwarderLog.add(this, "error", appName, "Android notification permission is disabled; the payment-details shortcut could not be shown.")
        }
    }

    private fun appLabel(pkg: String): String = try {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) { pkg }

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
        "\\b(received|credited|you got|money received|payment received|paid\\s+you|upi credit|cashback received)\\b",
        RegexOption.IGNORE_CASE
    ).containsMatchIn(value)

    private fun isOtp(value: String) = Regex(
        "\\b(otp|one[- ]time password|verification code|security code|login code|passcode)\\b",
        RegexOption.IGNORE_CASE
    ).containsMatchIn(value)
}
