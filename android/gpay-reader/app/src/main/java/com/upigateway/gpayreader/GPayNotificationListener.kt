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

    private fun saveDiagnostic(key: String, value: String) {
        getSharedPreferences("gpay_reader", MODE_PRIVATE).edit().putString(key, value).apply()
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        saveDiagnostic("listener_state", "connected")
        saveDiagnostic("listener_connected_at", Instant.now().toString())
    }

    override fun onListenerDisconnected() {
        saveDiagnostic("listener_state", "disconnected")
        super.onListenerDisconnected()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        // Monitor notifications across installed apps. Only payment notifications containing
        // this gateway order reference and an INR amount are sent to the gateway.

        val prefs = getSharedPreferences("gpay_reader", MODE_PRIVATE)
        val endpoint = prefs.getString("endpoint", "")?.trim().orEmpty().trimEnd('/')
        val token = prefs.getString("token", "")?.trim().orEmpty()
        val extras = sbn.notification.extras
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
            ?.takeIf { it.isNotBlank() }
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            ?.joinToString("\n") { it.toString() }.orEmpty()
        val message = listOf(text, lines).filter { it.isNotBlank() }.distinct().joinToString("\n")
        val now = Instant.now().toString()

        prefs.edit()
            .putString("last_gpay_notification_at", now)
            .putString("last_gpay_notification_title", title.take(100))
            .putInt("gpay_notification_count", prefs.getInt("gpay_notification_count", 0) + 1)
            .apply()

        if (!endpoint.startsWith("https://") || token.length < 40) {
            saveDiagnostic("last_forward_result", "Missing HTTPS gateway URL or device token")
            return
        }
        if (title.isBlank() && message.isBlank()) {
            saveDiagnostic("last_forward_result", "Notification had no readable title or text")
            return
        }
        val combinedText = "$title\\n$message"
        val hasGatewayOrder = Regex("MBG[-_\\\\s]*[A-Z0-9]{6,}", RegexOption.IGNORE_CASE).containsMatchIn(combinedText)
        val hasInrAmount = Regex("(₹|INR\\\\s*|Rs\\\\.?\\\\s*)[\\\\d,]+(?:\\\\.[0-9]{1,2})?", RegexOption.IGNORE_CASE).containsMatchIn(combinedText)
        if (!hasGatewayOrder || !hasInrAmount) return

        val payload = JSONObject().apply {
            put("source", "upi_notification")
            put("package", sbn.packageName)
            put("app", sbn.packageName)
            put("title", title)
            put("message", message)
            put("received_at", Instant.ofEpochMilli(sbn.postTime).toString())
        }.toString()

        executor.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$endpoint/api/macrodroid/notification").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 15000
                    readTimeout = 15000
                    doOutput = true
                    setRequestProperty("Authorization", "Bearer $token")
                    setRequestProperty("Content-Type", "application/json; charset=utf-8")
                    setRequestProperty("Accept", "application/json")
                }
                connection.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                val code = connection.responseCode
                val stream = if (code in 200..299) connection.inputStream else connection.errorStream
                val responseText = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val responseMessage = runCatching {
                    JSONObject(responseText).optString("message").ifBlank {
                        JSONObject(responseText).optString("error")
                    }
                }.getOrDefault("")
                saveDiagnostic(
                    "last_forward_result",
                    if (code in 200..299) "Server accepted notification (HTTP $code)"
                    else "Server rejected notification (HTTP $code): ${responseMessage.take(180)}"
                )
                saveDiagnostic("last_forwarded_at", Instant.now().toString())
            } catch (error: Exception) {
                saveDiagnostic("last_forward_result", "Network error: ${error.javaClass.simpleName}")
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
