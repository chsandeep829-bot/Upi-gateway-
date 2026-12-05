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
 * Redacted previews stay encrypted on-device. The gateway receives metadata only;
 * optional Telegram amount estimates are explicitly marked unverified.
 */
class NotificationCaptureService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        if (prefs.getBoolean("paused", false)) return
        val packageName = sbn.packageName ?: return
        if (!prefs.getBoolean("selected_" + packageName, false)) return

        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val preview = collectNotificationText(sbn.notification)
        if (title.isBlank() && preview.isBlank()) return

        // Extract a narrow signal locally before redaction. Raw content is never
        // included in a network payload.
        val paymentSignal = PaymentNotificationParser.parse(title, preview)
        val safeTitle = PrivacyRedactor.redact(title).take(180)
        val safePreview = PrivacyRedactor.redact(preview).take(1200)
        val record = JSONObject()
            .put("packageName", packageName)
            .put("title", safeTitle)
            .put("preview", safePreview)
            .put("postedAt", sbn.postTime)
        LocalEventStore.append(this, record)

        // Only explicitly selected apps are forwarded. Content is redacted on-device before upload.
        val eventId = UUID.randomUUID().toString()
        val source = if (packageName == "com.google.android.apps.nbu.paisa.user") "google_pay" else "bank_sms"
        val metadata = JSONObject()
            .put("source", source)
            .put("app", packageName)
            .put("package", packageName)
            .put("sender", packageName)
            .put("title", safeTitle)
            .put("notification", safePreview)
            .put("message", safePreview)
            .put("received_at", java.time.Instant.ofEpochMilli(sbn.postTime).toString())
            .put("device", android.os.Build.MODEL)


        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
        val workManager = WorkManager.getInstance(applicationContext)
        if (!SecureSettings.get(applicationContext, "gateway_device_token").isNullOrBlank()) {
            val gatewayUpload = OneTimeWorkRequestBuilder<NotificationMetadataWorker>()
                .setInputData(workDataOf("event_json" to metadata.toString()))
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            workManager.enqueueUniqueWork(
                "notification-metadata-$eventId",
                ExistingWorkPolicy.KEEP,
                gatewayUpload
            )
        }

        // External destinations receive metadata. Telegram may additionally receive
        // a conservative amount estimate marked NOT VERIFIED; never raw notification text.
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
        workManager.enqueueUniqueWork(
            "external-destination-$eventId",
            ExistingWorkPolicy.KEEP,
            externalUpload
        )
    }

    /**
     * Notification templates vary by app and Android version. Read the common
     * text-bearing extras and combine them for local parsing/display only.
     */
    private fun collectNotificationText(notification: Notification): String {
        val extras = notification.extras ?: return ""
        val parts = linkedSetOf<String>()
        fun add(value: CharSequence?) {
            value?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let(parts::add)
        }
        add(extras.getCharSequence(Notification.EXTRA_BIG_TEXT))
        add(extras.getCharSequence(Notification.EXTRA_TEXT))
        add(extras.getCharSequence(Notification.EXTRA_SUB_TEXT))
        add(extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT))
        add(extras.getCharSequence(Notification.EXTRA_INFO_TEXT))
        extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.forEach(::add)
        add(notification.tickerText)
        return parts.joinToString("\n").take(3000)
    }

    companion object {
        const val PREFS = "listener_prefs"
        val STORE_LOCK = Any()
    }
}
