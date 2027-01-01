package com.novabill.app

import com.novabill.app.data.model.InvoiceItem
import com.novabill.app.domain.InvoiceCalculator
import org.junit.Assert.assertEquals
import org.junit.Test

class InvoiceCalculatorTest {
    @Test
    fun calculatesPercentDiscountAndTax() {
        val items = listOf(
            InvoiceItem(id = "1", ownerId = "u1", name = "Design", quantity = 2.0, unitPrice = 150.0, lineTotal = 300.0),
            InvoiceItem(id = "2", ownerId = "u1", name = "Hosting", quantity = 3.0, unitPrice = 19.99, lineTotal = 59.97),
        )
        val totals = InvoiceCalculator.calculate(items, "percent", 10.0, 18.0, 50.0)
        assertEquals(359.97, totals.subtotal, 0.001)
        assertEquals(36.0, totals.discountAmount, 0.001)
        assertEquals(58.31, totals.taxAmount, 0.001)
        assertEquals(382.28, totals.total, 0.001)
        assertEquals(332.28, totals.balanceDue, 0.001)
    }

    @Test
    fun clampsFixedDiscountToSubtotal() {
        val items = listOf(InvoiceItem(id = "1", ownerId = "u1", name = "Consult", quantity = 1.0, unitPrice = 100.0, lineTotal = 100.0))
        val totals = InvoiceCalculator.calculate(items, "fixed", 250.0, 10.0, 0.0)
        assertEquals(100.0, totals.discountAmount, 0.001)
        assertEquals(0.0, totals.total, 0.001)
    }

    @Test
    fun formatsInvoiceNumberSafely() {
        assertEquals("NOVA-0005", InvoiceCalculator.formatInvoiceNumber("nova!", 5L))
        assertEquals("INV-1001", InvoiceCalculator.formatInvoiceNumber("", 1001L))
    }

    @Test
    fun normalizesDiscountTypeAndValue() {
        assertEquals("fixed", InvoiceCalculator.normalizeDiscountType("fixed"))
        assertEquals("percent", InvoiceCalculator.normalizeDiscountType("percent"))
        assertEquals("percent", InvoiceCalculator.normalizeDiscountType("unknown"))

        assertEquals(100.0, InvoiceCalculator.normalizeDiscountValue("fixed", 250.0, 100.0), 0.001)
        assertEquals(0.0, InvoiceCalculator.normalizeDiscountValue("fixed", -15.0, 100.0), 0.001)
        assertEquals(100.0, InvoiceCalculator.normalizeDiscountValue("percent", 140.0, 100.0), 0.001)
        assertEquals(0.0, InvoiceCalculator.normalizeDiscountValue("percent", -5.0, 100.0), 0.001)
        assertEquals(0.0, InvoiceCalculator.normalizeDiscountValue("fixed", Double.NaN, 100.0), 0.001)
    }

    @Test
    fun normalizesAmountPaidForPaidAndUnpaidInvoices() {
        assertEquals(382.28, InvoiceCalculator.normalizeAmountPaid("paid", 0.0, 382.28), 0.001)
        assertEquals(382.28, InvoiceCalculator.normalizeAmountPaid("paid", 100.0, 382.28), 0.001)
        assertEquals(50.0, InvoiceCalculator.normalizeAmountPaid("sent", 50.0, 382.28), 0.001)
        assertEquals(382.28, InvoiceCalculator.normalizeAmountPaid("sent", 500.0, 382.28), 0.001)
        assertEquals(0.0, InvoiceCalculator.normalizeAmountPaid("draft", -10.0, 382.28), 0.001)
        assertEquals(0.0, InvoiceCalculator.normalizeAmountPaid("sent", Double.NaN, 382.28), 0.001)
    }

    @Test
    fun guardsNegativeAndOverLimitCalculationInputs() {
        val items = listOf(
            InvoiceItem(id = "1", ownerId = "u1", name = "Bad", quantity = -2.0, unitPrice = 50.0, lineTotal = 0.0),
            InvoiceItem(id = "2", ownerId = "u1", name = "Good", quantity = 1.0, unitPrice = 200.0, lineTotal = 200.0),
        )
        val totals = InvoiceCalculator.calculate(items, "percent", 150.0, 120.0, -25.0)
        assertEquals(200.0, totals.subtotal, 0.001)
        assertEquals(200.0, totals.discountAmount, 0.001)
        assertEquals(0.0, totals.taxAmount, 0.001)
        assertEquals(0.0, totals.total, 0.001)
        assertEquals(0.0, totals.balanceDue, 0.001)
    }

    @Test
    fun roundsCurrencyMatchingWebImplementation() {
        assertEquals(1.01, InvoiceCalculator.roundCurrency(1.005), 0.0001)
        assertEquals(0.03, InvoiceCalculator.roundCurrency(0.025), 0.0001)
        assertEquals(0.13, InvoiceCalculator.roundCurrency(0.125), 0.0001)
        assertEquals(1.02, InvoiceCalculator.roundCurrency(1.015), 0.0001)
        assertEquals(-1.0, InvoiceCalculator.roundCurrency(-1.005), 0.0001)
        assertEquals(-0.02, InvoiceCalculator.roundCurrency(-0.025), 0.0001)
        assertEquals(-0.12, InvoiceCalculator.roundCurrency(-0.125), 0.0001)
        assertEquals(-1.01, InvoiceCalculator.roundCurrency(-1.015), 0.0001)
        assertEquals(0.0, InvoiceCalculator.roundCurrency(-0.005), 0.0001)
        assertEquals(0.0, InvoiceCalculator.roundCurrency(Double.NaN), 0.0001)
        assertEquals(0.0, InvoiceCalculator.roundCurrency(Double.POSITIVE_INFINITY), 0.0001)
        assertEquals(0.0, InvoiceCalculator.roundCurrency(Double.NEGATIVE_INFINITY), 0.0001)
    }

    @Test
    fun validatesLineItemsAgainstRules() {
        InvoiceCalculator.validateLineItems(
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "Valid", quantity = 2.0, unitPrice = 0.0)),
        )

        val invalidCases = listOf(
            emptyList(),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "ZeroQty", quantity = 0.0, unitPrice = 10.0)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "NegQty", quantity = -1.0, unitPrice = 10.0)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "NaNQty", quantity = Double.NaN, unitPrice = 10.0)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "InfQty", quantity = Double.POSITIVE_INFINITY, unitPrice = 10.0)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "TooMany", quantity = 1_000_001.0, unitPrice = 1.0)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "NegPrice", quantity = 1.0, unitPrice = -0.01)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "NaNPrice", quantity = 1.0, unitPrice = Double.NaN)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "NegInfPrice", quantity = 1.0, unitPrice = Double.NEGATIVE_INFINITY)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "TooPricey", quantity = 1.0, unitPrice = 100_000_001.0)),
            listOf(InvoiceItem(id = "i1", ownerId = "u1", name = "LineTotalCap", quantity = 100.0, unitPrice = 20_000_000.0)),
        )
        invalidCases.forEach { items ->
            var threw = false
            try {
                InvoiceCalculator.validateLineItems(items)
            } catch (_: IllegalArgumentException) {
                threw = true
            }
            assertEquals("Expected IllegalArgumentException for $items", true, threw)
        }
    }

    @Test
    fun calculatesBalanceDueForPaidDraftSentAndNonFiniteInputs() {
        val items = listOf(InvoiceItem(id = "1", ownerId = "u1", name = "Retainer", quantity = 1.0, unitPrice = 100.0))

        val paidFromZero = InvoiceCalculator.calculate(items, "percent", 0.0, 10.0, 0.0, status = "paid")
        assertEquals(110.0, paidFromZero.total, 0.001)
        assertEquals(0.0, paidFromZero.balanceDue, 0.001)

        val paidFromPartial = InvoiceCalculator.calculate(items, "percent", 0.0, 10.0, 40.0, status = "paid")
        assertEquals(0.0, paidFromPartial.balanceDue, 0.001)

        val sentPartial = InvoiceCalculator.calculate(items, "percent", 0.0, 10.0, 40.0, status = "sent")
        assertEquals(70.0, sentPartial.balanceDue, 0.001)

        val draftUnpaid = InvoiceCalculator.calculate(items, "percent", 0.0, 10.0, 0.0, status = "draft")
        assertEquals(110.0, draftUnpaid.balanceDue, 0.001)

        val nonFinite = InvoiceCalculator.calculate(
            items,
            "percent",
            Double.NaN,
            Double.POSITIVE_INFINITY,
            Double.NEGATIVE_INFINITY,
            status = "sent",
        )
        assertEquals(100.0, nonFinite.subtotal, 0.001)
        assertEquals(0.0, nonFinite.discountAmount, 0.001)
        assertEquals(0.0, nonFinite.taxAmount, 0.001)
        assertEquals(100.0, nonFinite.total, 0.001)
        assertEquals(100.0, nonFinite.balanceDue, 0.001)

        val paidNonFinite = InvoiceCalculator.calculate(items, "fixed", Double.POSITIVE_INFINITY, Double.NaN, Double.NaN, status = "paid")
        assertEquals(0.0, paidNonFinite.balanceDue, 0.001)
    }
}
