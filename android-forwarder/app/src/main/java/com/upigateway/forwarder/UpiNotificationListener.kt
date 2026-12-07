package com.upigateway.forwarder

import android.content.Intent
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.security.MessageDigest

/** Incoming notification text is inspected locally only; it is never forwarded. */
class UpiNotificationListener : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val config = SecureConfig.load(this)
        if (!config.optBoolean("connected", false)) return
        val providers = config.optJSONArray("providers") ?: return
        if ((0 until providers.length()).none { providers.optString(it) == sbn.packageName }) return

        val age = System.currentTimeMillis() - sbn.postTime
        if (age < 0 || age > 5 * 60 * 1000L) return

        val extras = sbn.notification.extras
        val title = extras.getCharSequence("android.title")?.toString().orEmpty()
        val text = extras.getCharSequence("android.text")?.toString().orEmpty()
        val big = extras.getCharSequence("android.bigText")?.toString().orEmpty()
        val localText = listOf(title, text, big).filter { it.isNotBlank() }.distinct().joinToString(" ")
        if (localText.isBlank() || isOtp(localText) || !isIncomingCredit(localText)) return

        val digest = MessageDigest.getInstance("SHA-256")
            .digest((sbn.packageName + "|" + sbn.postTime + "|" + localText).toByteArray())
            .joinToString("") { "%02x".format(it) }
        val prefs = getSharedPreferences("upi_forwarder_review_prompts", MODE_PRIVATE)
        val seen = prefs.getStringSet("prompt_hashes", emptySet())?.toMutableSet() ?: mutableSetOf()
        if (digest in seen) return
        seen.add(digest)
        prefs.edit().putStringSet("prompt_hashes", seen.toList().takeLast(200).toSet()).apply()

        val appName = try {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(sbn.packageName, 0)).toString()
        } catch (_: Exception) { sbn.packageName }

        // Launch the selected UPI app automatically; Android may still block background launches.
        val orderId = Regex(
            """\b(?:order\s*(?:id|no|number|ref)|merchant\s*order\s*id)\s*[:#-]?\s*([A-Z0-9_-]{5,40})\b""",
            RegexOption.IGNORE_CASE
        ).find(localText)?.groupValues?.get(1).orEmpty()

        getSharedPreferences("upi_history_navigation", MODE_PRIVATE).edit()
            .putString("pending_package", sbn.packageName)
            .putString("pending_order_id", orderId)
            .putLong("requested_at", System.currentTimeMillis())
            .putString("review_package", sbn.packageName)
            .putLong("review_until", System.currentTimeMillis() + 5 * 60 * 1000L)
            .apply()

        ForwarderLog.add(this, "received", appName,
            "Incoming payment alert detected locally. Attempting automatic app launch and transaction-history scan; notification text was not forwarded.")
        try {
            val launch = packageManager.getLaunchIntentForPackage(sbn.packageName)
            if (launch == null) {
                ForwarderLog.add(this, "error", appName, "Automatic launch unavailable: no launch activity for this UPI app.")
                return
            }
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            startActivity(launch)
            ForwarderLog.add(this, "received", appName, "Automatic UPI app launch requested. Accessibility will look for History/Transactions.")
        } catch (e: Exception) {
            ForwarderLog.add(this, "error", appName,
                "Android blocked automatic app launch (" + e.javaClass.simpleName + "). Keep the phone unlocked and allow background activity launches if your device provides that setting.")
        }
    }

    private fun isIncomingCredit(value: String): Boolean = Regex(
        "\\b(received|credited|you got|money received|payment received|upi credit|cashback received)\\b",
        RegexOption.IGNORE_CASE
    ).containsMatchIn(value)

    private fun isOtp(value: String) = Regex(
        "\\b(otp|one[- ]time password|verification code|security code|login code|passcode)\\b",
        RegexOption.IGNORE_CASE
    ).containsMatchIn(value)
}
