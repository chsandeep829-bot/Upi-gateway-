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

// Structured payment details are archived as JSON; this service never confirms payments.
class UpiAccessibilityMonitor : AccessibilityService() {
    private val worker = Executors.newSingleThreadExecutor()
    private var lastScanAt = 0L
    private var lastFingerprint = ""

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        event ?: return
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED &&
            event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED &&
            event.eventType != AccessibilityEvent.TYPE_VIEW_SCROLLED &&
            event.eventType != AccessibilityEvent.TYPE_VIEW_FOCUSED &&
            event.eventType != AccessibilityEvent.TYPE_VIEW_CLICKED) return
        val pkg = event.packageName?.toString() ?: return
        val config = SecureConfig.load(this)
        if (!config.optBoolean("connected", false)) return
        val providers = config.optJSONArray("providers") ?: return
        if ((0 until providers.length()).none { providers.optString(it) == pkg }) return

        if (!isReviewSessionActive(pkg)) return

        val now = SystemClock.elapsedRealtime()
        if (now - lastScanAt < 1200L) return
        lastScanAt = now
        val root = rootInActiveWindow ?: return
        if (root.isPassword) return
        val visible = ArrayList<String>()
        collectVisibleText(root, visible, 0)
        val distinctVisible = visible.map { it.trim() }.filter { it.isNotBlank() }.distinct()
        if (distinctVisible.isEmpty()) {
            tryOpenHistoryTab(pkg)
            return
        }
        // Preserve every visible label/value from the provider's current screen.
        val screenText = distinctVisible.joinToString(" ").take(5000)
        val pendingAmount = getSharedPreferences("upi_history_navigation", MODE_PRIVATE)
            .getString("pending_amount", "").orEmpty()
        val utr = extractUtr(screenText)
        val amountMatchesPending = pendingAmount.isNotBlank() && containsPendingAmount(screenText, pendingAmount)
        val pendingRecentContext = amountMatchesPending &&
            Regex("""\\b(today|just now|\\d{1,2}\\s*(?:min|mins|minute|minutes)\\s*ago)\\b""", RegexOption.IGNORE_CASE)
                .containsMatchIn(screenText)
        // The review is armed by an incoming-credit notification. Provider detail pages
        // often omit "today/just now", so do not require a recent-date marker here.
        val extractedAmount = extractAmount(screenText)
        val amountMatches = pendingAmount.isNotBlank() && amountsEqual(extractedAmount, pendingAmount)
        val incomingContext = Regex(
            """\b(received|credited|money received|payment received|received from|credited from|incoming)\b""",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(screenText)
        val detailContext = Regex(
            """\b(transaction details|payment details|successful|completed|success|credited|received)\b""",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(screenText)
        if (!looksLikeTransactionScreen(screenText)) {
            // Do not navigate away from a transaction detail page that is already open.
            tryOpenHistoryTab(pkg)
            logScanOnce(pkg, "Waiting for a readable transaction detail page: " + screenText.take(180))
            return
        }
        if (utr.isNotBlank() && extractedAmount.isNotBlank() &&
            !(incomingContext || amountMatches)) {
            logScanOnce(pkg, "Reference and amount found, but incoming/success context was not clear.")
            return
        }

        if (utr.isBlank()) {
            val prefs = getSharedPreferences("upi_history_navigation", MODE_PRIVATE)
            val alreadyOpened = prefs.getString("detail_opened_amount", "").orEmpty()
            if (pendingAmount.isNotBlank() && alreadyOpened != pendingAmount &&
                clickRecentMatchingAmountRow(root, pendingAmount, 0)) {
                prefs.edit().putString("detail_opened_amount", pendingAmount).apply()
                ForwarderLog.add(this, "received", appLabel(pkg),
                    "Opened the visible recent incoming transaction matching the notification amount; waiting for its details screen.")
                return
            }
            ForwarderLog.add(this, "received", appLabel(pkg),
                "Transaction screen scanned. No readable UTR/reference on this screen yet; waiting for a readable details screen.")
            return
        }

        val fingerprint = "$pkg|$utr"
        if (fingerprint == lastFingerprint) return
        lastFingerprint = fingerprint

        val token = config.optString("deviceToken")
        val endpoint = config.optString("endpoint")
        if (token.length !in 40..200 || !endpoint.startsWith("https://")) return

        val provider = appLabel(pkg)
        val amount = extractedAmount
        val date = extractDate(screenText)
        val time = extractTime(screenText)
        val status = extractStatus(screenText)
        val direction = extractDirection(screenText)
        val counterparty = extractCounterparty(screenText)
        val orderId = extractOrderId(screenText).ifBlank {
            getSharedPreferences("upi_history_navigation", MODE_PRIVATE)
                .getString("pending_order_id", "").orEmpty()
        }
        val transactionId = extractTransactionId(screenText).ifBlank { utr }
        val payerVpa = extractVpa(screenText, "from")
        val payeeVpa = extractVpa(screenText, "to")
        val bankName = extractBankName(screenText)
        val details = JSONObject()
            .put("schema_version", 1)
            .put("order_id", orderId)
            .put("utr", utr)
            .put("transaction_id", transactionId)
            .put("amount", amount)
            .put("currency", "INR")
            .put("transaction_date", date)
            .put("transaction_time", time)
            .put("transaction_status", status)
            .put("direction", direction)
            .put("counterparty", counterparty)
            .put("payer_vpa", payerVpa)
            .put("payee_vpa", payeeVpa)
            .put("bank_name", bankName)
            .put("upi_app", provider)
            .put("package_name", pkg)
            .put("captured_at", Instant.now().toString())
            .put("visible_details", screenText.take(1800))

        val payload = JSONObject()
            .put("source", providerSource(pkg))
            .put("app", provider)
            .put("sender", pkg)
            .put("title", "UPI transaction details")
            // The archive route stores this JSON string in its existing message column.
            .put("message", details.toString())
            .put("order_id", orderId)
            .put("utr", utr)
            .put("transaction_id", transactionId)
            .put("amount", amount)
            .put("currency", "INR")
            .put("transaction_date", date)
            .put("transaction_time", time)
            .put("transaction_status", status)
            .put("direction", direction)
            .put("counterparty", counterparty)
            .put("payer_vpa", payerVpa)
            .put("payee_vpa", payeeVpa)
            .put("bank_name", bankName)
            .put("received_at", Instant.now().toString())
            .put("event_type", "accessibility_transaction_history")

        ForwarderLog.add(this, "received", provider, "Transaction history details captured: UTR $utr")
        worker.execute {
            val archiveUrl = endpoint
                .replace(Regex("/api/macrodroid/notification/?$"), "/api/macrodroid/events")
                .replace(Regex("/api/macrodroid/events/?$"), "/api/macrodroid/events")
            val result = GatewayForwarder.postDetailed(archiveUrl, token, payload)
            if (result.ok) {
                getSharedPreferences("upi_history_navigation", MODE_PRIVATE).edit()
                    .remove("pending_order_id").apply()
                ForwarderLog.add(this, "forwarded", provider,
                    "HTTP " + result.statusCode + ": " + result.response)
            } else {
                ForwarderLog.add(this, "error", provider,
                    "HTTP " + result.statusCode + ": " + result.response)
                lastFingerprint = ""
            }
        }
    }

    private fun isReviewSessionActive(pkg: String): Boolean {
        val prefs = getSharedPreferences("upi_history_navigation", MODE_PRIVATE)
        val reviewPkg = prefs.getString("review_package", null)
        val until = prefs.getLong("review_until", 0L)
        if (reviewPkg != pkg || System.currentTimeMillis() > until) {
            if (System.currentTimeMillis() > until) {
                prefs.edit().remove("review_package").remove("review_until")
                    .remove("pending_package").remove("requested_at").apply()
            }
            return false
        }
        return true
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
            ForwarderLog.add(this, "received", appLabel(pkg),
                "Opened the visible History/Transactions control after the review alert.")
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



    private fun amountsEqual(first: String, second: String): Boolean {
        fun normalize(value: String): String {
            val number = value.replace(",", "").trim().toBigDecimalOrNull() ?: return ""
            return number.stripTrailingZeros().toPlainString()
        }
        val a = normalize(first)
        val b = normalize(second)
        return a.isNotBlank() && a == b
    }

    private fun logScanOnce(pkg: String, message: String) {
        val fingerprint = "$pkg|$message"
        if (fingerprint == lastFingerprint) return
        lastFingerprint = fingerprint
        ForwarderLog.add(this, "received", appLabel(pkg), message.take(260))
    }

    private fun containsPendingAmount(screenText: String, amount: String): Boolean {
        val normalized = amount.replace(",", "")
        if (normalized.isBlank()) return false
        val pattern = Regex("""(?:₹|INR\\s*|Rs\\.?\\s*)\\s*${Regex.escape(normalized)}(?:\\.\\d{1,2})?""", RegexOption.IGNORE_CASE)
        return pattern.containsMatchIn(screenText)
    }

    private fun clickRecentMatchingAmountRow(node: AccessibilityNodeInfo, amount: String, depth: Int): Boolean {
        if (depth > 12 || node.isPassword) return false
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val clicked = clickRecentMatchingAmountRow(child, amount, depth + 1)
            child.recycle()
            if (clicked) return true
        }
        if (!node.isClickable || node.childCount > 8) return false
        val rowText = subtreeText(node, 0).lowercase(Locale.ROOT)
        val normalizedAmount = amount.replace(",", "")
        val amountPattern = Regex("""(?:₹|inr\s*|rs\.?\s*)\s*${Regex.escape(normalizedAmount)}(?:\.\d{1,2})?""", RegexOption.IGNORE_CASE)
        val incoming = Regex("""\b(received|credited|money received|payment received)\b""").containsMatchIn(rowText)
        val recent = Regex("""\b(today|just now|\d{1,2}\s*(?:min|mins|minute|minutes)\s*ago)\b""").containsMatchIn(rowText)
        if (!amountPattern.containsMatchIn(rowText) || !incoming || !recent) return false
        return node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
    }

    private fun subtreeText(node: AccessibilityNodeInfo, depth: Int): String {
        if (depth > 10 || node.isPassword) return ""
        val parts = mutableListOf(node.text?.toString().orEmpty(), node.contentDescription?.toString().orEmpty())
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            parts.add(subtreeText(child, depth + 1))
            child.recycle()
        }
        return parts.filter { it.isNotBlank() }.joinToString(" ").take(1200)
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
        if (s.length !in 2..300) return false
        if (Regex("\\b(otp|one[- ]time password|password|passcode|upi pin|enter pin|cvv|security code)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)) return false
        return Regex("\\b(utr|rrn|reference|order|transaction|txn|amount|bank|vpa|₹|inr|rs\\.?|credited|debited|received|paid|successful|completed|date|time|today|yesterday|mins? ago|minutes? ago|just now|to|from)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
    }

    private fun isFieldLabel(value: String): Boolean =
        Regex("\\b(utr|rrn|reference|order\\s*(id|no|number|ref)|merchant\\s*order\\s*id|transaction\\s*(id|no|number)|txn\\s*(id|no|number)|amount|date|time|status|paid to|received from|sent to|credited from)\\b", RegexOption.IGNORE_CASE)
            .containsMatchIn(value)

    private fun isLikelyFieldValue(value: String): Boolean {
        val s = value.trim()
        if (s.length !in 2..80) return false
        if (Regex("\\b(otp|password|passcode|upi pin|cvv|security code)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)) return false
        return Regex("^(?:[A-Z0-9-]{8,40}|[A-Z0-9._-]{2,80}@[A-Z0-9.-]{2,80}|[0-9]{1,2}[/-][0-9]{1,2}[/-][0-9]{2,4}|[0-9]{1,2}:[0-9]{2}(?:\\s*[ap]m)?|₹\\s*[0-9,]+(?:\\.[0-9]{1,2})?)$", RegexOption.IGNORE_CASE)
            .matches(s)
    }

    private fun looksLikeTransactionScreen(s: String): Boolean {
        val hasAmount = Regex("(₹|INR|Rs\\.?\\s*)\\s*[0-9][0-9,]*(\\.[0-9]{1,2})?", RegexOption.IGNORE_CASE).containsMatchIn(s)
        val hasReference = Regex("\\b(UTR|RRN|reference|UPI\\s*REF|bank\\s*ref|transaction\\s*(id|no|number)|txn\\s*(id|no|number))\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
        val hasHistoryContext = Regex("\\b(transaction|payment|history|details|credited|debited|received|successful|completed)\\b", RegexOption.IGNORE_CASE).containsMatchIn(s)
        return hasHistoryContext && (hasAmount || hasReference)
    }

    private fun extractUtr(s: String): String {
        val patterns = listOf(
            Regex("""\b(?:UTR(?:\s*(?:NO|NUMBER))?|RRN(?:\s*(?:NO|NUMBER))?|UPI\s*REF(?:ERENCE)?\.?(?:\s*(?:NO|NUMBER))?\.?|UPI\s*TXN(?:\s*(?:ID|NO|NUMBER))?|BANK\s*REF(?:ERENCE)?\.?(?:\s*(?:NO|NUMBER))?|REFERENCE\s*(?:NO|NUMBER|ID))\s*[:#.-]?\s*([A-Z0-9-]{8,30})\b""", RegexOption.IGNORE_CASE),
            Regex("""\b(?:TRANSACTION\s*(?:ID|REF(?:ERENCE)?|NO|NUMBER)|TXN\s*(?:ID|REF(?:ERENCE)?|NO|NUMBER))\s*[:#.-]?\s*([A-Z0-9-]{8,30})\b""", RegexOption.IGNORE_CASE)
        )
        for (pattern in patterns) {
            val value = pattern.find(s)?.groupValues?.get(1)
            if (!value.isNullOrBlank()) return value.uppercase(Locale.ROOT)
        }
        return ""
    }


    private fun extractOrderId(s: String): String =
        Regex("""\b(?:ORDER\s*(?:ID|NO|NUMBER|REF(?:ERENCE)?)|MERCHANT\s*ORDER\s*ID)\s*[:#-]?\s*([A-Z0-9_-]{5,40})\b""", RegexOption.IGNORE_CASE)
            .find(s)?.groupValues?.get(1)?.take(40).orEmpty()

    private fun extractTransactionId(s: String): String =
        Regex("""\b(?:TRANSACTION\s*(?:ID|NO|NUMBER)|TXN\s*(?:ID|NO|NUMBER))\s*[:#-]?\s*([A-Z0-9-]{6,40})\b""", RegexOption.IGNORE_CASE)
            .find(s)?.groupValues?.get(1)?.uppercase(Locale.ROOT).orEmpty()

    private fun extractVpa(s: String, direction: String): String {
        val pattern = if (direction == "from") {
            Regex("""\b(?:from|payer)\s+([A-Z0-9._-]+@[A-Z0-9.-]+)\b""", RegexOption.IGNORE_CASE)
        } else {
            Regex("""\b(?:to|payee)\s+([A-Z0-9._-]+@[A-Z0-9.-]+)\b""", RegexOption.IGNORE_CASE)
        }
        return pattern.find(s)?.groupValues?.get(1)?.take(100).orEmpty()
    }

    private fun extractBankName(s: String): String =
        Regex("""\b([A-Z][A-Z0-9 ]{1,30}\s+(?:BANK|BANK LTD|PAYMENTS BANK))\b""", RegexOption.IGNORE_CASE)
            .find(s)?.groupValues?.get(1)?.trim()?.take(60).orEmpty()

    private fun extractAmount(s: String): String {
        val currencyAmount = Regex("(?:₹|INR\\s*|Rs\\.?\\s*)([0-9][0-9,]*(?:\\.[0-9]{1,2})?)", RegexOption.IGNORE_CASE)
            .find(s)?.groupValues?.get(1)
        val labelledAmount = Regex("""\bamount\s*[:=-]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b""", RegexOption.IGNORE_CASE)
            .find(s)?.groupValues?.get(1)
        return (currencyAmount ?: labelledAmount).orEmpty().replace(",", "")
    }

    private fun extractDate(s: String): String =
        Regex("\\b(today|yesterday|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4})\\b", RegexOption.IGNORE_CASE)
            .find(s)?.value.orEmpty()

    private fun extractTime(s: String): String =
        Regex("\\b\\d{1,2}:\\d{2}\\s*(?:am|pm)?\\b", RegexOption.IGNORE_CASE)
            .find(s)?.value.orEmpty()

    private fun extractStatus(s: String): String =
        Regex("\\b(successful|completed|success|pending|failed)\\b", RegexOption.IGNORE_CASE)
            .find(s)?.value?.uppercase(Locale.ROOT).orEmpty()

    private fun extractDirection(s: String): String =
        Regex("\\b(credited|received|debited|sent|paid)\\b", RegexOption.IGNORE_CASE)
            .find(s)?.value?.uppercase(Locale.ROOT).orEmpty()

    private fun extractCounterparty(s: String): String {
        val match = Regex("\\b(?:paid to|sent to|received from|credited from|debited to|from|to)\\s+([A-Za-z][A-Za-z .'-]{1,50})", RegexOption.IGNORE_CASE)
            .find(s) ?: return ""
        return match.groupValues[1].trim().take(60)
    }

    private fun providerSource(pkg: String): String = when (pkg) {
        "com.google.android.apps.nbu.paisa.user" -> "google_pay"
        "com.phonepe.app" -> "phonepe"
        "net.one97.paytm" -> "paytm"
        "in.org.npci.upiapp" -> "bhim"
        else -> "other"
    }

    private fun appLabel(pkg: String): String = try {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (_: Exception) { pkg }

    private fun isRecentTransaction(s: String): Boolean {
        val lower = s.lowercase(Locale.getDefault())
        if (lower.contains("just now")) return true
        val relative = Regex("\\b(\\d{1,2})\\s*(min|mins|minute|minutes)\\s*ago\\b").find(lower)
        if (relative != null) return (relative.groupValues[1].toIntOrNull() ?: 99) <= 15
        val today = lower.contains("today")
        val timeMatch = Regex("\\b(\\d{1,2}):(\\d{2})\\s*(am|pm)?\\b", RegexOption.IGNORE_CASE).find(s)
        if (today && timeMatch != null) {
            val hourRaw = timeMatch.groupValues[1].toIntOrNull() ?: return false
            val minute = timeMatch.groupValues[2].toIntOrNull() ?: return false
            val suffix = timeMatch.groupValues[3].uppercase(Locale.ROOT)
            val hour = when (suffix) { "AM" -> if (hourRaw == 12) 0 else hourRaw; "PM" -> if (hourRaw == 12) 12 else hourRaw + 12; else -> hourRaw }
            if (hour !in 0..23 || minute !in 0..59) return false
            val diff = Duration.between(LocalTime.of(hour, minute), LocalTime.now()).toMinutes()
            return diff in 0..15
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
                !diff.isNegative && diff.toMinutes() <= 15
            } catch (_: Exception) { false }
        }
        return false
    }

    override fun onInterrupt() {}
    override fun onDestroy() { worker.shutdown(); super.onDestroy() }
}
