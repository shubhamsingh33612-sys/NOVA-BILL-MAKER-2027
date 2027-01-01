package com.novabill.app.domain

import com.novabill.app.data.model.InvoiceItem
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

data class InvoiceTotals(
    val subtotal: Double,
    val discountAmount: Double,
    val taxAmount: Double,
    val total: Double,
    val balanceDue: Double,
)

object InvoiceCalculator {
    // Matches JavaScript Number.EPSILON (2^-52) used in src/lib/invoiceMath.ts
    private const val JS_NUMBER_EPSILON = 2.220446049250313E-16

    fun roundCurrency(value: Double): Double {
        if (!value.isFinite()) return 0.0
        val scaled = (value + JS_NUMBER_EPSILON) * 100.0
        if (!scaled.isFinite()) return 0.0
        // Matches JS Math.round() (round half toward +Infinity) rather than IEEE 754 half-to-even
        val rounded = if (scaled == 0.49999999999999994) 0.0 else floor(scaled + 0.5)
        val result = rounded / 100.0
        return if (result == 0.0) 0.0 else result
    }

    fun normalizeDiscountType(raw: String): String {
        return if (raw == "fixed") "fixed" else "percent"
    }

    fun normalizeDiscountValue(
        discountType: String,
        discountValue: Double,
        subtotal: Double,
    ): Double {
        if (!discountValue.isFinite()) return 0.0
        val safeSubtotal = if (subtotal.isFinite()) max(0.0, subtotal) else 0.0
        return if (normalizeDiscountType(discountType) == "percent") {
            discountValue.coerceIn(0.0, 100.0)
        } else {
            roundCurrency(discountValue.coerceIn(0.0, safeSubtotal))
        }
    }

    fun normalizeAmountPaid(
        status: String,
        amountPaid: Double,
        total: Double,
    ): Double {
        val safeTotal = if (total.isFinite()) roundCurrency(max(0.0, total)) else 0.0
        if (status == "paid") return safeTotal
        val safePaid = if (amountPaid.isFinite()) amountPaid else 0.0
        return roundCurrency(safePaid.coerceIn(0.0, safeTotal))
    }

    fun validateLineItems(items: List<InvoiceItem>) {
        require(items.isNotEmpty() && items.size <= 200) {
            "Invoice must contain between 1 and 200 line items."
        }
        items.forEachIndexed { idx, item ->
            val label = item.name.trim().ifEmpty { "#${idx + 1}" }
            require(item.quantity.isFinite() && item.quantity > 0.0 && item.quantity <= 1_000_000.0) {
                "Line item '$label' quantity must be finite, greater than 0, and at most 1,000,000."
            }
            require(item.unitPrice.isFinite() && item.unitPrice >= 0.0 && item.unitPrice <= 100_000_000.0) {
                "Line item '$label' unitPrice must be finite and between 0 and 100,000,000."
            }
            val lineTotal = roundCurrency(item.quantity * item.unitPrice)
            require(lineTotal.isFinite() && lineTotal >= 0.0 && lineTotal <= 1_000_000_000.0) {
                "Line item '$label' lineTotal must be finite and at most 1,000,000,000."
            }
        }
    }

    fun calculate(
        items: List<InvoiceItem>,
        discountType: String,
        discountValue: Double,
        taxRate: Double,
        amountPaid: Double = 0.0,
        status: String = "",
    ): InvoiceTotals {
        val subtotal = roundCurrency(
            items.sumOf { item ->
                val qty = if (item.quantity.isFinite()) max(0.0, item.quantity) else 0.0
                val price = if (item.unitPrice.isFinite()) max(0.0, item.unitPrice) else 0.0
                roundCurrency(qty * price)
            },
        )
        val normalizedType = normalizeDiscountType(discountType)
        val normalizedDiscount = normalizeDiscountValue(normalizedType, discountValue, subtotal)
        val discountAmount = if (normalizedType == "percent") {
            roundCurrency(subtotal * normalizedDiscount / 100.0)
        } else {
            roundCurrency(normalizedDiscount)
        }
        val taxable = max(0.0, roundCurrency(subtotal - discountAmount))
        val safeTax = if (taxRate.isFinite()) min(100.0, max(0.0, taxRate)) else 0.0
        val taxAmount = roundCurrency(taxable * safeTax / 100.0)
        val total = roundCurrency(taxable + taxAmount)
        val paid = normalizeAmountPaid(status, amountPaid, total)
        val balanceDue = roundCurrency(max(0.0, total - paid))
        return InvoiceTotals(subtotal, discountAmount, taxAmount, total, balanceDue)
    }

    fun formatInvoiceNumber(prefix: String, sequence: Long): String {
        val clean = prefix.uppercase().replace(Regex("[^A-Z0-9_-]"), "").take(16).ifEmpty { "INV" }
        return "$clean-${sequence.coerceAtLeast(1).toString().padStart(4, '0')}"
    }
}
