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

/**
 * Captures notifications only from apps explicitly selected by the device owner.
 * Redacted previews stay encrypted on-device. The gateway receives event metadata;
 * an optional amount-only signal is sent only to the user's configured destination.
 */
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

        // Extract a narrow incoming-payment signal locally before redaction.
        // The raw title/body are never placed in a network payload.
        val paymentSignal = PaymentNotificationParser.parse(title, preview)

        val safeTitle = PrivacyRedactor.redact(title).take(180)
        val safePreview = PrivacyRedactor.redact(preview).take(1200)
        val record = JSONObject()
            .put("packageName", packageName)
            .put("title", safeTitle)
            .put("preview", safePreview)
            .put("postedAt", sbn.postTime)
        if (paymentSignal != null) {
            record.put("paymentSignal", paymentSignal.direction)
                .put("amountMinor", paymentSignal.amountMinor)
        }
        LocalEventStore.append(this, record)

        // Dashboard API receives metadata only. Never upload notification content or amount.
        val eventId = UUID.randomUUID().toString()
        val metadata = JSONObject()
            .put("eventId", eventId)
            .put("eventUid", eventId)
            .put("deviceId", prefs.getString("device_id", "local-device") ?: "local-device")
            .put("packageName", packageName)
            .put("sourceType", "upi")
            .put("postedAt", sbn.postTime)
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val workManager = WorkManager.getInstance(applicationContext)
        if (!prefs.getString("device_token", null).isNullOrBlank()) {
            val gatewayUpload = OneTimeWorkRequestBuilder<NotificationMetadataWorker>()
                .setInputData(workDataOf("event_json" to metadata.toString()))
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            workManager.enqueueUniqueWork("notification-metadata-$eventId", ExistingWorkPolicy.KEEP, gatewayUpload)
        }

        // Direct Telegram gets only a conservative amount signal (if recognized),
        // marked unverified. The raw notification text is never forwarded.
        val externalEvent = JSONObject(metadata.toString())
        if (paymentSignal != null) {
            externalEvent.put("paymentSignal", paymentSignal.direction)
                .put("amountMinor", paymentSignal.amountMinor)
        }
        val externalUpload = OneTimeWorkRequestBuilder<DestinationDeliveryWorker>()
            .setInputData(workDataOf("event_json" to externalEvent.toString()))
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        workManager.enqueueUniqueWork("external-destination-$eventId", ExistingWorkPolicy.KEEP, externalUpload)
    }

    companion object {
        const val PREFS = "listener_prefs"
        val STORE_LOCK = Any()
    }
}
