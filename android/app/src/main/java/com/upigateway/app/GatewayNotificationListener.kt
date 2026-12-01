package com.upigateway.app

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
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
        // Intentionally read package/timestamp metadata only. Never inspect title, text,
        // bigText, messaging, extras, account details, payment references or notification views.
        val packageName = sbn.packageName ?: return
        val prefs = getSharedPreferences("gateway_sources", MODE_PRIVATE)
        val upiPackages = prefs.getStringSet("upi_packages", emptySet()).orEmpty()
        val providerPackages = prefs.getStringSet("provider_packages", emptySet()).orEmpty()
        val sourceType = when (packageName) {
            in upiPackages -> "upi"
            in providerPackages -> "provider"
            else -> return
        }
        val deviceId = prefs.getString("device_id", null) ?: return
        val user = FirebaseAuth.getInstance().currentUser ?: return
        val eventId = UUID.nameUUIDFromBytes(
            (packageName + ":" + sbn.postTime.toString() + ":" + sbn.id.toString()).toByteArray()
        ).toString()

        serviceScope.launch {
            try {
                val token = user.getIdToken(false).await().token ?: return@launch
                val payload = JSONObject()
                    .put("eventId", eventId)
                    .put("deviceId", deviceId)
                    .put("packageName", packageName)
                    .put("sourceType", sourceType)
                    .put("postedAt", sbn.postTime)
                postJson("/api/notification/events", token, payload)
            } catch (error: Exception) {
                Log.w("GatewayListener", "Notification metadata sync failed", error)
            }
        }
    }

    private fun postJson(path: String, token: String, payload: JSONObject) {
        val base = BuildConfig.API_BASE_URL.trimEnd('/')
        if (base.contains("YOUR_APP_DOMAIN")) return
        val connection = (URL(base + path).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 12000
            readTimeout = 12000
            doOutput = true
            setRequestProperty("Authorization", "Bearer " + token)
            setRequestProperty("Content-Type", "application/json")
        }
        try {
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            if (connection.responseCode !in 200..299) {
                Log.w("GatewayListener", "Server rejected notification metadata: " + connection.responseCode)
            }
        } finally {
            connection.disconnect()
        }
    }
}
