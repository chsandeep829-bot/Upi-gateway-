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
        // Google Pay can place order references in expanded/subtitle fields rather
        // than EXTRA_TEXT. Collect notification-visible CharSequence fields too.
        val extraParts = mutableListOf(title, text)
        listOf(
            Notification.EXTRA_SUB_TEXT,
            Notification.EXTRA_SUMMARY_TEXT,
            Notification.EXTRA_INFO_TEXT,
            Notification.EXTRA_TITLE_BIG
        ).forEach { key -> extras.getCharSequence(key)?.toString()?.let(extraParts::add) }
        extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.forEach { extraParts.add(it.toString()) }
        extras.keySet().forEach { key ->
            val value = extras.get(key)
            if (value is CharSequence) extraParts.add(value.toString())
            if (value is Array<*>) value.filterIsInstance<CharSequence>().forEach { extraParts.add(it.toString()) }
        }
        val message = extraParts.filter { it.isNotBlank() }.distinct().joinToString("\n").take(8000)
        val now = Instant.now().toString()

        prefs.edit()
            .putString("last_upi_notification_at", now)
            .putString("last_upi_notification_title", title.take(100))
            .putInt("upi_notification_count", prefs.getInt("upi_notification_count", 0) + 1)
            .apply()

        if (!endpoint.startsWith("https://") || token.length < 40) {
            saveDiagnostic("last_forward_result", "Missing HTTPS gateway URL or device token")
            return
        }
        if (title.isBlank() && message.isBlank()) {
            saveDiagnostic("last_forward_result", "Notification had no readable title or text")
            return
        }
        val combinedText = "$title\n$message"
        val orderRef = Regex(
            """(?:^|[^A-Z0-9])(?:ORDER\\s*)?(MBG[-_\\s]*(?!SUPPORT\\b)[A-Z0-9]{6,})\\b""",
            RegexOption.IGNORE_CASE
        ).find(combinedText)?.groupValues?.get(1).orEmpty()
        val hasInrAmount = Regex("(₹|INR\\s*|Rs\\.?\\s*)[\\d,]+(?:\\.[0-9]{1,2})?", RegexOption.IGNORE_CASE).containsMatchIn(combinedText)
        if (orderRef.isBlank() || !hasInrAmount) return

        val payload = JSONObject().apply {
            put("source", "upi_notification")
            put("order_id", orderRef)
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
                    val json = JSONObject(responseText)
                    val messageText = json.optString("message").ifBlank { json.optString("error") }
                    val mismatch = json.optString("mismatch")
                    val matchedRef = json.optString("matchedOrderRef")
                    listOf(messageText, mismatch.takeIf { it.isNotBlank() }?.let { "mismatch=$it" },
                        matchedRef.takeIf { it.isNotBlank() }?.let { "matched=$it" })
                        .filterNotNull().filter { it.isNotBlank() }.joinToString(" | ")
                }.getOrDefault("")
                saveDiagnostic(
                    "last_forward_result",
                    if (code in 200..299) "Gateway response (HTTP $code): ${responseMessage.take(180)}"
                    else "Gateway rejected notification (HTTP $code): ${responseMessage.take(180)}"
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
