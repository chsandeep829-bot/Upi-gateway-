package com.upigateway.listener

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import java.util.UUID
import java.util.concurrent.TimeUnit

class NotificationCaptureService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        if (prefs.getBoolean("paused", false)) return
        val packageName = sbn.packageName ?: return
        if (!prefs.getBoolean("selected_" + packageName, false)) return

        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString()
            ?: extras.getCharSequence(Notification.EXTRA_TEXT)?.toString().orEmpty()
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
            ?.joinToString("\n") { it.toString() }.orEmpty()
        val preview = if (lines.isNotBlank()) lines else text
        if (title.isBlank() && preview.isBlank()) return

        // Redact before encryption/storage so the unmasked text is not retained.
        val safeTitle = PrivacyRedactor.redact(title).take(180)
        val safePreview = PrivacyRedactor.redact(preview).take(1200)
        val record = JSONObject()
            .put("packageName", packageName)
            .put("title", safeTitle)
            .put("preview", safePreview)
            .put("postedAt", sbn.postTime)

        LocalEventStore.append(this, record)

        // Upload event metadata only. Notification title and preview text stay encrypted on-device.
        if (prefs.getString("device_token", null).isNullOrBlank()) return
        val deviceId = prefs.getString("device_id", null) ?: return
        val eventId = UUID.randomUUID().toString()
        val metadata = JSONObject()
            .put("eventId", eventId)
            // Stable across WorkManager retries; the server enforces device/event_uid uniqueness.
            .put("eventUid", eventId)
            .put("deviceId", deviceId)
            .put("packageName", packageName)
            .put("sourceType", "upi")
            // Upload only an unambiguous amount in paise; never upload notification text.
            .put("amountMinor", NotificationAmountParser.parseAmountMinor("$safeTitle\n$safePreview") ?: JSONObject.NULL)
            .put("postedAt", sbn.postTime)
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val upload = OneTimeWorkRequestBuilder<NotificationMetadataWorker>()
            .setInputData(workDataOf("event_json" to metadata.toString()))
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(applicationContext).enqueueUniqueWork(
            "notification-metadata-$eventId",
            ExistingWorkPolicy.KEEP,
            upload
        )
    }

    companion object {
        const val PREFS = "listener_prefs"
        val STORE_LOCK = Any()
    }
}
