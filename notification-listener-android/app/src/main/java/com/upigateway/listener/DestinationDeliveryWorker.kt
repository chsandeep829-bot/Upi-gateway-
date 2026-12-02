package com.upigateway.listener

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Sends only event metadata to explicitly configured destinations.
 * Notification title/body, OTPs, amounts, UTRs and account data are never included.
 */
class DestinationDeliveryWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val raw = inputData.getString("event_json") ?: return Result.failure()
        val event = try { JSONObject(raw) } catch (_: Exception) { return Result.failure() }
        val prefs = applicationContext.getSharedPreferences(NotificationCaptureService.PREFS, Context.MODE_PRIVATE)
        if (prefs.getBoolean("paused", false)) return Result.success()

        val telegramToken = SecureSettings.get(applicationContext, "telegram_bot_token")
        val telegramChat = SecureSettings.get(applicationContext, "telegram_chat_id")
        val webhook = SecureSettings.get(applicationContext, "custom_webhook_url")
        val webhookSecret = SecureSettings.get(applicationContext, "custom_webhook_secret")
        var retryNeeded = false
        var permanentFailure = false

        if (!telegramToken.isNullOrBlank() && !telegramChat.isNullOrBlank()) {
            val text = "Notification event\nApp: ${event.optString("packageName")}\nEvent: ${event.optString("eventId")}\nTime: ${event.optLong("postedAt")}"
            val payload = JSONObject().put("chat_id", telegramChat).put("text", text)
            when (postJson("https://api.telegram.org/bot${telegramToken}/sendMessage", payload, null)) {
                2 -> Unit
                1 -> retryNeeded = true
                else -> permanentFailure = true
            }
        }

        if (!webhook.isNullOrBlank()) {
            if (!webhook.startsWith("https://", true)) {
                permanentFailure = true
            } else {
                val payload = JSONObject()
                    .put("event", "notification.metadata")
                    .put("eventId", event.optString("eventId"))
                    .put("deviceId", event.optString("deviceId"))
                    .put("packageName", event.optString("packageName"))
                    .put("postedAt", event.optLong("postedAt"))
                when (postJson(webhook, payload, webhookSecret)) {
                    2 -> Unit
                    1 -> retryNeeded = true
                    else -> permanentFailure = true
                }
            }
        }
        return when {
            retryNeeded -> Result.retry()
            permanentFailure -> Result.failure()
            else -> Result.success()
        }
    }

    // 2=success, 1=retryable server/network failure, 0=permanent client/config failure.
    private fun postJson(endpoint: String, payload: JSONObject, bearer: String?): Int {
        return try {
            val connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 12000
                readTimeout = 12000
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                if (!bearer.isNullOrBlank()) setRequestProperty("Authorization", "Bearer $bearer")
            }
            try {
                connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                when (connection.responseCode) {
                    in 200..299 -> 2
                    408, 425, 429 -> 1
                    in 500..599 -> 1
                    else -> 0
                }
            } finally { connection.disconnect() }
        } catch (_: Exception) { 1 }
    }
}
