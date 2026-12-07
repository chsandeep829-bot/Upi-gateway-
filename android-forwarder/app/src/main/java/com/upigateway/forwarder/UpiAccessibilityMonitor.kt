package com.upigateway.forwarder

import android.accessibilityservice.AccessibilityService
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.util.Locale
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
        tryOpenHistoryTab(pkg)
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
        if (!looksLikeTransactionScreen(screenText) || !isRecentTransaction(screenText)) return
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
            .put("title", "Recent visible transaction details")
            .put("message", screenText)
            .put("received_at", Instant.now().toString())
            .put("event_type", "accessibility_transaction_review")
        ForwarderLog.add(this, "received", provider, screenText)
        worker.execute {
            val result = GatewayForwarder.postDetailed(endpoint.replace(Regex("/api/macrodroid/notification/?$"), "/api/macrodroid/events"), token, payload)
            if (result.ok) ForwarderLog.add(this, "forwarded", provider, "HTTP " + result.statusCode + ": " + result.response)
            else ForwarderLog.add(this, "error", provider, "HTTP " + result.statusCode + ": " + result.response)
        }
    }

    private fun tryOpenHistoryTab(pkg: String) {
        val prefs = getSharedPreferences("upi_history_navigation", MODE_PRIVATE)
        if (prefs.getString("pending_package", null) != pkg) return
        val requestedAt = prefs.getLong("requested_at", 0L)
        if (requestedAt <= 0L || System.currentTimeMillis() - requestedAt > 30_000L) {
            prefs.edit().remove("pending_package").remove("requested_at").apply()
            return
        }
        val root = rootInActiveWindow ?: return
        if (clickHistoryControl(root, 0)) {
            prefs.edit().remove("pending_package").remove("requested_at").apply()
        }
    }

    private fun clickHistoryControl(node: AccessibilityNodeInfo, depth: Int): Boolean {
        if (depth > 12) return false
        val text = node.text?.toString()?.trim()?.lowercase(Locale.ROOT).orEmpty()
        val description = node.contentDescription?.toString()?.trim()?.lowercase(Locale.ROOT).orEmpty()
        val exactLabels = setOf("history", "transactions", "transaction history", "passbook", "payment history")
        if (text in exactLabels || description in exactLabels) {
            if (node.isClickable && node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true
            var parent = node.parent
            repeat(3) {
                if (parent != null) {
                    val current = parent
                    if (current.isClickable && current.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
                        current.recycle()
                        return true
                    }
                    parent = current.parent
                    current.recycle()
                }
            }
            parent?.recycle()
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val clicked = clickHistoryControl(child, depth + 1)
            child.recycle()
            if (clicked) return true
        }
        return false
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
        return Regex("\\b(utr|rrn|reference|transaction|txn|amount|₹|inr|rs\\.?|credited|debited|received|paid|successful|completed|date|time|today|yesterday|mins? ago|minutes? ago|just now)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
    }

    private fun looksLikeTransactionScreen(s: String): Boolean {
        val hasAmount = Regex("(₹|INR|Rs\\.?\\s*)\\s*[0-9][0-9,]*(\\.[0-9]{1,2})?", RegexOption.IGNORE_CASE).containsMatchIn(s)
        val hasReference = Regex("\\b(UTR|RRN|reference|transaction\\s*(id|no|number)|txn\\s*(id|no|number))\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
        val hasHistoryContext = Regex("\\b(transaction|payment|history|details|credited|debited|received|successful|completed)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
        return hasHistoryContext && (hasAmount || hasReference)
    }

    private fun isRecentTransaction(s: String): Boolean {
        val lower = s.lowercase(Locale.getDefault())
        if (lower.contains("just now")) return true
        val relative = Regex("\\b(\\d{1,2})\\s*(min|mins|minute|minutes)\\s*ago\\b").find(lower)
        if (relative != null) return (relative.groupValues[1].toIntOrNull() ?: 99) <= 5
        val today = lower.contains("today")
        val timeMatch = Regex("\\b(\\d{1,2}):(\\d{2})\\s*(am|pm)?\\b", RegexOption.IGNORE_CASE).find(s)
        if (today && timeMatch != null) {
            val hourRaw = timeMatch.groupValues[1].toIntOrNull() ?: return false
            val minute = timeMatch.groupValues[2].toIntOrNull() ?: return false
            val suffix = timeMatch.groupValues[3].uppercase(Locale.ROOT)
            val hour = when (suffix) { "AM" -> if (hourRaw == 12) 0 else hourRaw; "PM" -> if (hourRaw == 12) 12 else hourRaw + 12; else -> hourRaw }
            if (hour !in 0..23 || minute !in 0..59) return false
            val diff = Duration.between(LocalTime.of(hour, minute), LocalTime.now()).toMinutes()
            return diff in 0..5
        }
        val date = Regex("\\b(\\d{1,2})[/-](\\d{1,2})[/-](\\d{2,4})\\b").find(s)
        if (date != null && timeMatch != null) {
            val day = date.groupValues[1].toInt()
            val month = date.groupValues[2].toInt()
            var year = date.groupValues[3].toInt()
            if (year < 100) year += 2000
            val rawHour = timeMatch.groupValues[1].toInt()
            val minute = timeMatch.groupValues[2].toInt()
            val suffix = timeMatch.groupValues[3].uppercase(Locale.ROOT)
            val hour = when (suffix) { "AM" -> if (rawHour == 12) 0 else rawHour; "PM" -> if (rawHour == 12) 12 else rawHour + 12; else -> rawHour }
            return try {
                val transactionTime = LocalDate.of(year, month, day).atTime(hour, minute)
                val diff = Duration.between(transactionTime, LocalDate.now().atTime(LocalTime.now()))
                !diff.isNegative && diff.toMinutes() <= 5
            } catch (_: Exception) { false }
        }
        return false
    }

    override fun onInterrupt() {}
    override fun onDestroy() { worker.shutdown(); super.onDestroy() }
}