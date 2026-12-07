package com.upigateway.forwarder

import android.accessibilityservice.AccessibilityService
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONObject
import java.time.Instant
import java.util.concurrent.Executors

class UpiAccessibilityMonitor : AccessibilityService() {
    private val worker = Executors.newSingleThreadExecutor()
    private var lastScanAt = 0L
    private var lastFingerprint = ""

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED &&
            event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString() ?: return
        val config = SecureConfig.load(this)
        val providers = config.optJSONArray("providers") ?: return
        if ((0 until providers.length()).none { providers.optString(it) == pkg }) return
        val now = SystemClock.elapsedRealtime()
        if (now - lastScanAt < 1200L) return
        lastScanAt = now
        val root = rootInActiveWindow ?: return
        if (root.isPassword) return
        val visible = ArrayList<String>()
        collectVisibleText(root, visible, 0)
        val filtered = visible.distinct().filter { isTransactionDetail(it) }
        if (filtered.isEmpty()) return
        val screenText = filtered.joinToString(" | ").take(1600)
        if (!looksLikeTransactionScreen(screenText)) return
        val fingerprint = "$pkg|$screenText"
        if (fingerprint == lastFingerprint) return
        lastFingerprint = fingerprint
        val token = config.optString("deviceToken")
        val endpoint = config.optString("endpoint")
        if (token.length < 40 || !endpoint.startsWith("https://")) return
        val provider = when (pkg) {
            "com.phonepe.app" -> "PhonePe"
            "com.google.android.apps.nbu.paisa.user" -> "Google Pay"
            "net.one97.paytm" -> "Paytm"
            "in.org.npci.upiapp" -> "BHIM"
            else -> return
        }
        val payload = JSONObject()
            .put("source", "google_pay")
            .put("app", provider)
            .put("sender", pkg)
            .put("title", "Visible transaction details reviewed")
            .put("message", screenText)
            .put("received_at", Instant.now().toString())
            .put("event_type", "accessibility_transaction_review")
        worker.execute {
            GatewayForwarder.post(endpoint.replace("/api/macrodroid/notification", "/api/macrodroid/events"), token, payload)
        }
    }

    private fun collectVisibleText(node: AccessibilityNodeInfo, out: MutableList<String>, depth: Int) {
        if (depth > 14 || out.size >= 250 || node.isPassword) return
        val text = node.text?.toString()?.trim().orEmpty()
        val desc = node.contentDescription?.toString()?.trim().orEmpty()
        if (text.isNotBlank()) out.add(text)
        if (desc.isNotBlank()) out.add(desc)
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            collectVisibleText(child, out, depth + 1)
            child.recycle()
        }
    }

    private fun isTransactionDetail(raw: String): Boolean {
        val s = raw.trim()
        if (s.length !in 2..240) return false
        if (Regex("\\b(otp|one[- ]time password|password|passcode|upi pin|enter pin|cvv|security code)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)) return false
        return Regex("\\b(utr|rrn|reference|transaction|txn|amount|₹|inr|rs\\.?|credited|debited|received|paid|successful|completed|date|time|from|to)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
    }

    private fun looksLikeTransactionScreen(s: String): Boolean {
        val hasAmount = Regex("(₹|INR|Rs\\.?\\s*)\\s*[0-9][0-9,]*(\\.[0-9]{1,2})?", RegexOption.IGNORE_CASE).containsMatchIn(s)
        val hasReference = Regex("\\b(UTR|RRN|reference|transaction\\s*(id|no|number)|txn\\s*(id|no|number))\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
        val hasHistoryContext = Regex("\\b(transaction|payment|history|details|credited|debited|received|successful|completed)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
        return hasHistoryContext && (hasAmount || hasReference)
    }

    override fun onInterrupt() {}
    override fun onDestroy() { worker.shutdown(); super.onDestroy() }
}