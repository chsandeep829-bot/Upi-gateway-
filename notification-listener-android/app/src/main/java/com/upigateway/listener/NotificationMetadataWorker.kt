package com.upigateway.listener

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import java.net.HttpURLConnection
import java.net.URL

/** Sends redacted, user-selected app notification alerts to the existing UPI Gateway device webhook. */
class NotificationMetadataWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val raw = inputData.getString("event_json") ?: return Result.failure()
        val token = SecureSettings.get(applicationContext, "gateway_device_token") ?: return Result.failure()
        val base = BuildConfig.API_BASE_URL.trimEnd('/')
        if (!base.startsWith("https://")) return Result.failure()
        return try {
            val connection = (URL("$base/api/macrodroid/notification").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 12000
                readTimeout = 12000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json")
            }
            try {
                connection.outputStream.use { it.write(raw.toByteArray(Charsets.UTF_8)) }
                when (connection.responseCode) {
                    in 200..299 -> Result.success()
                    408, 425, 429 -> Result.retry()
                    in 500..599 -> Result.retry()
                    else -> {
                        android.util.Log.w("GatewayForwarder", "Gateway rejected a notification event: HTTP ${connection.responseCode}")
                        Result.failure()
                    }
                }
            } finally { connection.disconnect() }
        } catch (error: Exception) {
            android.util.Log.w("GatewayForwarder", "Notification delivery failed; WorkManager will retry.", error)
            Result.retry()
        }
    }
}
