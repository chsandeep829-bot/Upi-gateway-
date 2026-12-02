package com.upigateway.app

/**
 * Local-only classifier for future, explicitly enabled SMS/payment-notification support.
 *
 * IMPORTANT:
 * - Never persist or upload [title] or [body].
 * - Only the coarse signal returned by [classify] may be considered for an alert.
 * - A signal is not proof of settlement; the server must still verify payments
 *   using the payment provider's authenticated API/webhook or bank reconciliation.
 * - OTPs, credentials, PIN prompts and messages containing account/card identifiers
 *   are rejected before classification.
 */
internal object PaymentSignalClassifier {
    enum class Kind { PAYMENT_RECEIVED, PAYMENT_SENT, NOT_PAYMENT, SENSITIVE_OR_UNKNOWN }

    data class Signal(val kind: Kind)

    private val sensitivePatterns = listOf(
        Regex("""(?i)\b(otp|one[- ]time password|verification code|authentication code)\b"""),
        Regex("""(?i)\b(up[i]?\s*pin|mpin|password|passcode|cvv|cvc|atm pin)\b"""),
        Regex("""(?i)\b(account|a/c|card)\s*(number|no\.?|ending|xx)\b"""),
        Regex("""(?i)\b\d{10,}\b""")
    )

    private val receivedPatterns = listOf(
        Regex("""(?i)\b(credited|received|payment received|money received|deposit successful)\b""")
    )
    private val sentPatterns = listOf(
        Regex("""(?i)\b(debited|sent|paid|payment successful|transfer successful)\b""")
    )

    fun classify(title: CharSequence?, body: CharSequence?): Signal {
        val text = listOfNotNull(title, body)
            .joinToString(" ")
            .take(2_000)

        if (text.isBlank()) return Signal(Kind.SENSITIVE_OR_UNKNOWN)
        if (sensitivePatterns.any { it.containsMatchIn(text) }) {
            return Signal(Kind.SENSITIVE_OR_UNKNOWN)
        }

        val received = receivedPatterns.any { it.containsMatchIn(text) }
        val sent = sentPatterns.any { it.containsMatchIn(text) }

        return when {
            received && !sent -> Signal(Kind.PAYMENT_RECEIVED)
            sent && !received -> Signal(Kind.PAYMENT_SENT)
            else -> Signal(Kind.NOT_PAYMENT)
        }
    }
}
