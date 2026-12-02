package com.upigateway.app

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

class GatewayNotificationListener : NotificationListenerService() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onDestroy() {
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        // Privacy by design: inspect package and timestamp only. Do not access
        // notification.extras, title, text, messaging styles, images or UTR/OTP data.
        val packageName = sbn.packageName ?: return
        val prefs = getSharedPreferences("gateway_sources", MODE_PRIVATE)
        val category = when (packageName) {
            in prefs.getStringSet("upi_packages", emptySet()).orEmpty() -> "upi"
            in prefs.getStringSet("provider_packages", emptySet()).orEmpty() -> "provider"
            else -> return
        }
        val deviceId = prefs.getString("device_id", null) ?: return
        if (FirebaseApp.getApps(this).isEmpty()) return
        val user = FirebaseAuth.getInstance().currentUser ?: return
        val eventId = UUID.nameUUIDFromBytes(
            "$packageName:${sbn.postTime}:${sbn.id}".toByteArray(Charsets.UTF_8)
        ).toString()

        serviceScope.launch {
            try {
                val token = user.getIdToken(false).await().token ?: return@launch
                val baseUrl = BuildConfig.API_BASE_URL.trimEnd('/')
                require(baseUrl.startsWith("https://")) { "API_BASE_URL must use HTTPS." }
                val connection = (URL("$baseUrl/api/notification/events").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 12000
                    readTimeout = 12000
                    doOutput = true
                    setRequestProperty("Authorization", "Bearer $token")
                    setRequestProperty("Content-Type", "application/json")
                }
                try {
                    val payload = JSONObject()
                        .put("eventId", eventId)
                        .put("deviceId", deviceId)
                        .put("packageName", packageName)
                        .put("sourceType", category)
                        .put("postedAt", sbn.postTime)
                    connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                    if (connection.responseCode !in 200..299) {
                        Log.w("GatewayListener", "Metadata upload rejected: HTTP ${connection.responseCode}")
                    }
                } finally {
                    connection.disconnect()
                }
            } catch (error: Exception) {
                Log.w("GatewayListener", "Metadata upload failed; no notification content was stored.", error)
            }
        }
    }
}
