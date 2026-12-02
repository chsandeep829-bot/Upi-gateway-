package com.upigateway.app

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.TimeUnit

class GatewayNotificationListener : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        // Metadata only: never read notification text, extras, images or payment references.
        val packageName = sbn.packageName ?: return
        val prefs = getSharedPreferences("gateway_sources", MODE_PRIVATE)
        val upiPackages = prefs.getStringSet("upi_packages", emptySet()).orEmpty()
        val providerPackages = prefs.getStringSet("provider_packages", emptySet()).orEmpty()
        val sourceType = when (packageName) {
            in upiPackages -> "upi"
            in providerPackages -> "provider"
            else -> return
        }
        if (prefs.getString("device_id", null) == null) return

        val eventId = UUID.nameUUIDFromBytes(
            (packageName + ":" + sbn.postTime.toString() + ":" + sbn.id.toString()).toByteArray()
        ).toString()
        val payload = JSONObject()
            .put("eventId", eventId)
            .put("deviceId", prefs.getString("device_id", ""))
            .put("packageName", packageName)
            .put("sourceType", sourceType)
            .put("postedAt", sbn.postTime)

        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val request = OneTimeWorkRequestBuilder<NotificationUploadWorker>()
            .setInputData(workDataOf("event_json" to payload.toString()))
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(applicationContext).enqueueUniqueWork(
            "notification-event-$eventId",
            ExistingWorkPolicy.KEEP,
            request
        )
    }
}
