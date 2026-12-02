package com.upigateway.listener

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Conservative, on-device extraction of incoming payment amount.
 *
 * This does not establish that a payment is genuine or settled. It only
 * recognizes an amount next to an incoming-payment phrase. Raw notification
 * text is never returned or uploaded by this parser.
 */
object PaymentNotificationParser {
    data class Signal(val direction: String, val amountMinor: Long)

    private val amountPattern = Regex(
        """(?:₹|INR\\s*|Rs\\.?\\s*)([0-9][0-9,]*(?:\\.[0-9]{1,2})?)""",
        RegexOption.IGNORE_CASE
    )
    private val incomingPattern = Regex(
        """\\b(received|credited|deposited|payment received|added to (?:your )?(?:bank )?account|got a payment)\\b""",
        RegexOption.IGNORE_CASE
    )
    private val outgoingPattern = Regex(
        """\\b(debited|sent|paid to|transferred to|withdrawn|purchase)\\b""",
        RegexOption.IGNORE_CASE
    )

    fun parse(title: String, preview: String): Signal? {
        val text = (title + "\\n" + preview).take(2400)
        if (!incomingPattern.containsMatchIn(text) || outgoingPattern.containsMatchIn(text)) return null
        val match = amountPattern.find(text) ?: return null
        return try {
            val rupees = BigDecimal(match.groupValues[1].replace(",", ""))
            if (rupees <= BigDecimal.ZERO || rupees.scale() > 2) return null
            val paise = rupees.multiply(BigDecimal(100)).setScale(0, RoundingMode.UNNECESSARY).longValueExact()
            if (paise <= 0L) null else Signal("INCOMING_UNVERIFIED", paise)
        } catch (_: Exception) {
            null
        }
    }
}
