package com.upigateway.listener

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject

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
    }

    companion object {
        const val PREFS = "listener_prefs"
        val STORE_LOCK = Any()
    }
}
