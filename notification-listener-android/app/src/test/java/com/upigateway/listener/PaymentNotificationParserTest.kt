package com.upigateway.listener

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PaymentNotificationParserTest {
    @Test
    fun parsesBhimStyleIncomingCredit() {
        val result = PaymentNotificationParser.parse(
            "Bharat Interface for Money",
            "Received INR 1.00 in your account from a sender. Check transaction history."
        )
        assertEquals(PaymentNotificationParser.Signal("INCOMING_UNVERIFIED", 100L), result)
    }

    @Test
    fun parsesRupeePrefixedCredit() {
        val result = PaymentNotificationParser.parse("Payment received", "₹ 1,250.50 credited to your account")
        assertEquals(PaymentNotificationParser.Signal("INCOMING_UNVERIFIED", 125050L), result)
    }

    @Test
    fun ignoresOutgoingPayment() {
        assertNull(PaymentNotificationParser.parse("UPI payment", "₹1.00 debited from your account"))
    }

    @Test
    fun ignoresAmbiguousMultipleAmounts() {
        assertNull(PaymentNotificationParser.parse("Credit alert", "₹100 credited. Available balance ₹900."))
    }

    @Test
    fun ignoresAmountWithoutIncomingLanguage() {
        assertNull(PaymentNotificationParser.parse("Balance update", "Available balance ₹900."))
    }

    @Test
    fun ignoresNonPositiveAmount() {
        assertNull(PaymentNotificationParser.parse("Received", "INR 0.00 credited"))
    }
}
