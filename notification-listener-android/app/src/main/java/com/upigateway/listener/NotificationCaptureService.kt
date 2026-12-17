package com.upigateway.listener

import android.app.Notification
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

/** Captures only notifications from apps explicitly selected by the device owner. */
class NotificationCaptureService : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val packageName = sbn.packageName ?: return
        if (!prefs.getBoolean("selected_" + packageName, false)) return
        if (SecureSettings.get(applicationContext, "gateway_device_token").isNullOrBlank()) return

        val extras = sbn.notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val preview = collectNotificationText(sbn.notification)
        if (title.isBlank() && preview.isBlank()) return

        val safeTitle = PrivacyRedactor.redact(title).take(180)
        val safePreview = PrivacyRedactor.redact(preview).take(1200)
        val orderRef = Regex("""(?i)\b(?:ORDER\s*)?(MBG[-_][A-Z0-9-]{6,})\b""")
            .find("$title\n$preview")?.groupValues?.get(1).orEmpty()
        LocalEventStore.append(applicationContext, JSONObject()
            .put("time", java.time.Instant.ofEpochMilli(sbn.postTime).toString())
            .put("stage", "captured")
            .put("app", packageName)
            .put("title", safeTitle)
            .put("order_ref", orderRef.ifBlank { "[not found in notification]" })
            .put("detail", if (orderRef.isBlank()) "No MBG order reference found in notification fields" else "Order reference extracted")
        )
        val source = if (packageName == "com.google.android.apps.nbu.paisa.user") "google_pay" else "bank_sms"
        val event = JSONObject()
            .put("source", source)
            .put("app", packageName)
            .put("sender", packageName)
            .put("title", safeTitle)
            .put("message", safePreview)
            .put("order_ref", orderRef)
            .put("received_at", java.time.Instant.ofEpochMilli(sbn.postTime).toString())

        val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        val request = OneTimeWorkRequestBuilder<NotificationMetadataWorker>()
            .setInputData(workDataOf("event_json" to event.toString()))
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(applicationContext).enqueueUniqueWork(
            "gateway-notification-${UUID.randomUUID()}",
            ExistingWorkPolicy.KEEP,
            request
        )
    }

    private fun collectNotificationText(notification: Notification): String {
        val extras = notification.extras ?: return ""
        val parts = linkedSetOf<String>()
        fun add(value: CharSequence?) { value?.toString()?.trim()?.takeIf { it.isNotEmpty() }?.let(parts::add) }
        add(extras.getCharSequence(Notification.EXTRA_BIG_TEXT))
        add(extras.getCharSequence(Notification.EXTRA_TEXT))
        add(extras.getCharSequence(Notification.EXTRA_SUB_TEXT))
        add(extras.getCharSequence(Notification.EXTRA_SUMMARY_TEXT))
        add(extras.getCharSequence(Notification.EXTRA_INFO_TEXT))
        extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.forEach(::add)
        add(notification.tickerText)
        return parts.joinToString("\n").take(3000)
    }

    companion object { const val PREFS = "listener_prefs" }
}