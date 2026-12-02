package com.upigateway.listener

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Conservative on-device extraction of an incoming-payment notification signal.
 * This is never proof of payment or settlement.
 *
 * Different UPI/bank apps use different wording. We accept a small set of
 * common English credit phrases and currency-prefixed amounts. Ambiguous
 * notifications (multiple amounts or mixed credit/debit language) are ignored.
 */
object PaymentNotificationParser {
    data class Signal(val direction: String, val amountMinor: Long)

    private val amountPattern = Regex(
        """(?:₹\s*|INR\s*|Rs\.?\s*|रु\.?\s*)([0-9][0-9,]*(?:\.[0-9]{1,2})?)""",
        RegexOption.IGNORE_CASE
    )
    private val incomingPattern = Regex(
        """\b(received|credited|credit alert|credit of|deposited|money received|payment received|added to (?:your )?(?:bank )?account|got a payment|upi\s*(?:cr|credit)|imps\s*credit|neft\s*credit)\b""",
        RegexOption.IGNORE_CASE
    )
    private val outgoingPattern = Regex(
        """\b(debited|debit alert|debit of|sent|paid to|transferred to|withdrawn|purchase|upi\s*(?:dr|debit))\b""",
        RegexOption.IGNORE_CASE
    )

    fun parse(title: String, preview: String): Signal? {
        val text = normalizeDigits((title + "\n" + preview)
            .replace('\u00A0', ' ')
            .replace('\u202F', ' ')
            .take(3000))
        val incoming = incomingPattern.containsMatchIn(text)
        val outgoing = outgoingPattern.containsMatchIn(text)
        if (!incoming || outgoing) return null

        // Never guess which figure is the payment amount when a notification
        // contains more than one currency amount (balance, fee, and credit etc.).
        val matches = amountPattern.findAll(text).toList()
        if (matches.size != 1) return null

        return try {
            val rupees = BigDecimal(matches.single().groupValues[1].replace(",", ""))
            if (rupees <= BigDecimal.ZERO || rupees.scale() > 2) return null
            val paise = rupees.multiply(BigDecimal(100))
                .setScale(0, RoundingMode.UNNECESSARY)
                .longValueExact()
            if (paise <= 0L) null else Signal("INCOMING_UNVERIFIED", paise)
        } catch (_: Exception) {
            null
        }
    }

    private fun normalizeDigits(value: String): String = buildString(value.length) {
        value.forEach { char ->
            val digit = Character.digit(char, 10)
            append(if (digit >= 0) digit else char)
        }
    }
}
