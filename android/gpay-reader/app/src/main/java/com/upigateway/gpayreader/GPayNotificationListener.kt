package com.upigateway.gpayreader

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.util.concurrent.Executors

class GPayNotificationListener : NotificationListenerService() {
    private val executor = Executors.newSingleThreadExecutor()
    private val gpayPackage = "com.google.android.apps.nbu.paisa.user"

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName != gpayPackage) return

        val prefs = getSharedPreferences("gpay_reader", MODE_PRIVATE)
        val endpoint = prefs.getString("endpoint", "")?.trim().orEmpty()
        val token = prefs.getString("token", "")?.trim().orEmpty()
        if (!endpoint.startsWith("https://") || token.length < 40) return

        val extras = sbn.notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
            ?.takeIf { it.isNotBlank() }
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            ?.joinToString("\n") { it.toString() }.orEmpty()
        val message = listOf(text, lines).filter { it.isNotBlank() }.distinct().joinToString("\n")
        if (title.isBlank() && message.isBlank()) return

        val payload = JSONObject().apply {
            put("source", "google_pay")
            put("package", gpayPackage)
            put("app", "Google Pay")
            put("title", title)
            put("message", message)
            put("received_at", Instant.ofEpochMilli(sbn.postTime).toString())
        }.toString()

        executor.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$endpoint/api/macrodroid/notification").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 10000
                    readTimeout = 10000
                    doOutput = true
                    setRequestProperty("Authorization", "Bearer $token")
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    setRequestProperty("Accept", "application/json")
                }
                connection.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                // Consume the response so the connection can be reused/closed cleanly.
                val stream = if (connection.responseCode in 200..299) connection.inputStream else connection.errorStream
                stream?.use { it.readBytes() }
            } catch (_: Exception) {
                // Notifications are best-effort; do not log payment text or device tokens.
            } finally {
                connection?.disconnect()
            }
        }
    }

    override fun onDestroy() {
        executor.shutdown()
        super.onDestroy()
    }
}
