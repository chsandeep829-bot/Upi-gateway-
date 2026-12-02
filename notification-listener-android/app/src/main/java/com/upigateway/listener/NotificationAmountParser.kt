package com.upigateway.listener

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Extracts one unambiguous INR amount from a notification preview.
 * The preview itself is never returned or uploaded.
 */
object NotificationAmountParser {
    private val amountPattern = Regex(
        "(?i)(?:₹|\\bINR\\s*|\\bRs\\.?\\s*)((?:[0-9]{1,2}(?:,[0-9]{2})*,[0-9]{3}|[0-9]{1,3}(?:,[0-9]{3})*|[0-9]+)(?:\\.[0-9]{1,2})?)"
    )

    fun parseAmountMinor(text: String): Long? {
        val matches = amountPattern.findAll(text).toList()
        if (matches.size != 1) return null

        return try {
            val rupees = BigDecimal(matches.single().groupValues[1].replace(",", ""))
            val paise = rupees.multiply(BigDecimal(100)).setScale(0, RoundingMode.UNNECESSARY)
            val minor = paise.longValueExact()
            if (minor in 100L..100_000_000L) minor else null
        } catch (_: ArithmeticException) {
            null
        } catch (_: NumberFormatException) {
            null
        }
    }
}
