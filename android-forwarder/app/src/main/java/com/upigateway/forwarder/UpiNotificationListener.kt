package com.upigateway.forwarder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest

/**
 * Incoming notification text is used locally only to decide whether to show
 * a review prompt. Notification content is never sent to the gateway.
 */
class UpiNotificationListener : NotificationListenerService() {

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

        // A tap on the review alert opens the UPI app. The accessibility service
        // may then open a clearly labelled History/Transactions control.
        val orderId = Regex(
            """\b(?:order\s*(?:id|no|number|ref)|merchant\s*order\s*id)\s*[:#-]?\s*([A-Z0-9_-]{5,40})\b""",
            RegexOption.IGNORE_CASE
        ).find(localText)?.groupValues?.get(1).orEmpty()

        getSharedPreferences("upi_history_navigation", MODE_PRIVATE).edit()
            .putString("pending_package", sbn.packageName)
            .putString("pending_order_id", orderId)
            .putLong("requested_at", System.currentTimeMillis())
            .putString("review_package", sbn.packageName)
            .putLong("review_until", System.currentTimeMillis() + 5 * 60 * 1000L)
            .apply()

        ForwarderLog.add(this, "received", appName,
            "Incoming payment alert detected locally. Waiting for transaction history review; notification content was not forwarded.")
        postReviewAlert(appName, sbn.packageName)
    }

    private fun postReviewAlert(appName: String, pkg: String) {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) return
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val channel = "upi_transaction_review"
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(
                NotificationChannel(channel, "UPI transaction review", NotificationManager.IMPORTANCE_HIGH)
            )
        }
        val launch = packageManager.getLaunchIntentForPackage(pkg) ?: return
        val pending = PendingIntent.getActivity(
            this, pkg.hashCode(), launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, channel) else Notification.Builder(this)
        notification.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("$appName transaction review needed")
            .setContentText("Tap to open $appName. Open the transaction details to forward its UTR and amount.")
            .setContentIntent(pending)
            .setAutoCancel(true)
        manager.notify(pkg.hashCode(), notification.build())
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
