package com.upigateway.app

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class NotificationUploadWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val raw = inputData.getString("event_json") ?: return Result.failure()
        val base = BuildConfig.API_BASE_URL.trimEnd('/')
        if (!base.startsWith("https://") || base.contains("YOUR_APP_DOMAIN")) return Result.failure()

        val user = FirebaseAuth.getInstance().currentUser ?: return Result.failure()
        return try {
            val token = user.getIdToken(false).await().token ?: return Result.retry()
            val connection = (URL("$base/api/notification/events").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 12000
                readTimeout = 12000
                doOutput = true
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json")
            }
            try {
                connection.outputStream.use { it.write(raw.toByteArray(Charsets.UTF_8)) }
                when (val status = connection.responseCode) {
                    in 200..299 -> Result.success()
                    408, 425, 429 -> Result.retry()
                    in 500..599 -> Result.retry()
                    401, 403 -> Result.failure()
                    else -> {
                        android.util.Log.w("GatewayUpload", "Server rejected event: HTTP $status")
                        Result.failure()
                    }
                }
            } finally {
                connection.disconnect()
            }
        } catch (error: Exception) {
            android.util.Log.w("GatewayUpload", "Could not upload notification metadata", error)
            Result.retry()
        }
    }
}
