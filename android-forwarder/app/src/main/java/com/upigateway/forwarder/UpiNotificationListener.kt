package com.upigateway.forwarder

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.os.Build
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest
import java.time.Instant
import java.util.concurrent.Executors
import org.json.JSONObject

class UpiNotificationListener : NotificationListenerService() {
    private val executor = Executors.newSingleThreadExecutor()

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val config = SecureConfig.load(this)
        if (!config.optBoolean("connected", false)) return
        val providers = config.optJSONArray("providers") ?: return
        if ((0 until providers.length()).none { providers.optString(it) == sbn.packageName }) return

        val postedAt = sbn.postTime
        val age = System.currentTimeMillis() - postedAt
        if (age < 0 || age > 5 * 60 * 1000L) return

        val extras = sbn.notification.extras
        val title = extras.getCharSequence("android.title")?.toString().orEmpty()
        val text = extras.getCharSequence("android.text")?.toString().orEmpty()
        val big = extras.getCharSequence("android.bigText")?.toString().orEmpty()
        val message = listOf(title, text, big).filter { it.isNotBlank() }.distinct().joinToString(" ")
        if (message.isBlank() || isOtp(message)) return

        val endpoint = config.optString("endpoint")
        val deviceToken = config.optString("deviceToken")
        if (!endpoint.startsWith("https://") || deviceToken.length !in 40..200) return

        val appName = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
        } catch (_: Exception) { sbn.packageName }

        val payload = JSONObject()
            .put("source", "google_pay")
            .put("app", appName)
            .put("sender", sbn.packageName)
            .put("title", title.take(180))
            .put("message", message.take(1200))
            .put("received_at", Instant.ofEpochMilli(postedAt).toString())

        val digest = MessageDigest.getInstance("SHA-256")
            .digest((sbn.packageName + "|" + postedAt + "|" + message).toByteArray())
            .joinToString("") { "%02x".format(it) }
        val prefs = getSharedPreferences("upi_forwarder_dedupe", MODE_PRIVATE)
        val seen = prefs.getStringSet("sent_hashes", emptySet())?.toMutableSet() ?: mutableSetOf()
        if (digest in seen) return
        seen.add(digest)
        prefs.edit().putStringSet("sent_hashes", seen.toList().takeLast(300).toSet()).apply()

        val incoming = Regex(
            "\\b(received|credited|you got|money received|payment received|upi credit)\\b",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(message)
        val target = if (incoming) endpoint else eventsEndpoint(endpoint)
        ForwarderLog.add(this, "received", appName, message)
        if (incoming) postReviewAlert(appName, sbn.packageName)

        executor.execute {
            val result = GatewayForwarder.postDetailed(target, deviceToken, payload)
            if (result.ok) {
                ForwarderLog.add(this, "forwarded", appName, "HTTP " + result.statusCode + ": " + result.response)
            } else {
                ForwarderLog.add(this, "error", appName, "HTTP " + result.statusCode + ": " + result.response)
                val current = prefs.getStringSet("sent_hashes", emptySet())?.toMutableSet() ?: mutableSetOf()
                current.remove(digest)
                prefs.edit().putStringSet("sent_hashes", current).apply()
            }
        }
    }

    private fun eventsEndpoint(value: String): String {
        val base = value.trim().trimEnd('/')
        return when {
            base.endsWith("/api/macrodroid/notification") -> base.removeSuffix("/api/macrodroid/notification") + "/api/macrodroid/events"
            base.endsWith("/api/macrodroid/events") -> base
            else -> base + "/api/macrodroid/events"
        }
    }

    private fun postReviewAlert(appName: String, pkg: String) {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) return
        val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val channel = "upi_transaction_review"
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(NotificationChannel(channel, "UPI transaction review", NotificationManager.IMPORTANCE_HIGH))
        }
        val launch = packageManager.getLaunchIntentForPackage(pkg) ?: return
        val pending = PendingIntent.getActivity(
            this, pkg.hashCode(), launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, channel) else Notification.Builder(this)
        notification.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("$appName payment message detected")
            .setContentText("Tap to open $appName and review the transaction. Do not approve or pay again.")
            .setContentIntent(pending)
            .setAutoCancel(true)
        manager.notify(pkg.hashCode(), notification.build())
    }

    private fun isOtp(value: String) = Regex(
        "\\b(otp|one[- ]time password|verification code|security code|login code|passcode)\\b",
        RegexOption.IGNORE_CASE
    ).containsMatchIn(value)

    override fun onDestroy() {
        executor.shutdown()
        super.onDestroy()
    }
}
