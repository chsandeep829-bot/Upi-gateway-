package com.upigateway.listener

/**
 * Removes common personal and financial identifiers before notification text
 * is persisted. This is a best-effort privacy filter, not a guarantee that
 * every sensitive value in arbitrary notification text can be detected.
 */
object PrivacyRedactor {
    private val email = Regex("(?i)\\b[A-Z0-9._%+-]+@([A-Z0-9.-]+\\.[A-Z]{2,})\\b")
    private val upiId = Regex("(?i)\\b[A-Z0-9._-]{2,}@[A-Z]{2,}\\b")
    private val phone = Regex("(?<!\\d)(?:\\+?\\d[\\s().-]*){9,13}(?!\\d)")
    private val longNumber = Regex("(?<!\\d)(?:\\d[ -]?){8,18}(?!\\d)")
    private val partiallyMaskedAccount = Regex("(?i)\\bX{2,}\\d{2,}\\b")
    private val otpContext = Regex("(?i)\\b(otp|one[- ]time password|verification code|security code)\\s*[:：-]?\\s*\\d{4,8}\\b")

    fun redact(value: String): String {
        // Preserve merchant order references before generic long-number masking.
        val orderRefs = mutableListOf<String>()
        var result = Regex("""(?i)\b(?:ORDER\s*)?(MBG[-_][A-Z0-9-]{6,})\b""").replace(value) { match ->
            orderRefs.add(match.value)
            "ZXQORDER" + (orderRefs.lastIndex) + "QXZ"
        }
        result = otpContext.replace(result) { match -> "${match.groupValues[1]}: [hidden]" }
        result = email.replace(result) { match -> "••••@${match.groupValues[1]}" }
        result = upiId.replace(result, "[UPI ID hidden]")
        result = partiallyMaskedAccount.replace(result, "[account hidden]")
        result = phone.replace(result) { match ->
            val digits = match.value.filter(Char::isDigit)
            if (digits.length in 10..13) "[number hidden]" else match.value
        }
        result = longNumber.replace(result) { match ->
            val digits = match.value.filter(Char::isDigit)
            if (digits.length in 8..18) "[number hidden]" else match.value
        }
        orderRefs.forEachIndexed { index, orderRef -> result = result.replace("ZXQORDER" + index + "QXZ", orderRef) }
        return result
    }
}
