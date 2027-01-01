package com.novabill.app.pdf

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import androidx.core.content.FileProvider
import com.novabill.app.data.model.BusinessProfile
import com.novabill.app.data.model.Invoice
import com.novabill.app.data.model.InvoiceItem
import com.novabill.app.domain.InvoiceCalculator
import java.io.File
import java.io.FileOutputStream

/**
 * Generates A4 PDF invoices across all 6 templates (3 Free + 3 Premium)
 * strictly using the NOVA AURA Fusion palette (White, #2563EB, #60A5FA, #0B1B34).
 */
object InvoicePdfGenerator {
    private val COLOR_BLUE = Color.parseColor("#2563EB")
    private val COLOR_LIGHT_BLUE = Color.parseColor("#60A5FA")
    private val COLOR_SOFT_BLUE = Color.parseColor("#EFF6FF")
    private val COLOR_NAVY = Color.parseColor("#0B1B34")
    private val COLOR_SLATE = Color.parseColor("#334155")
    private val COLOR_MUTED = Color.parseColor("#64748B")
    private val COLOR_SURFACE = Color.parseColor("#F8FAFC")
    private val COLOR_BORDER = Color.parseColor("#E2E8F0")

    private fun moneyPrefix(currency: String): String = when (currency) {
        "USD" -> "$"
        "EUR" -> "EUR "
        "GBP" -> "GBP "
        "INR" -> "INR "
        "CAD" -> "C$"
        "AUD" -> "A$"
        "JPY" -> "JPY "
        "SGD" -> "S$"
        "AED" -> "AED "
        else -> "$currency "
    }

    private fun fmt(amount: Double, currency: String): String =
        "${moneyPrefix(currency)}${"%.2f".format(InvoiceCalculator.roundCurrency(amount))}"

    fun generateInvoicePdf(
        context: Context,
        profile: BusinessProfile,
        invoice: Invoice,
        items: List<InvoiceItem>,
    ): File {
        val doc = PdfDocument()
        val pageInfo = PdfDocument.PageInfo.Builder(595, 842, 1).create() // A4 @ 72dpi
        val page = doc.startPage(pageInfo)
        val canvas = page.canvas

        val template = invoice.template.ifBlank { profile.pdfTemplate }.ifBlank { "modern" }
        val isExecutive = template == "executive"
        val isAura = template == "aura"
        val isCorporate = template == "corporate"

        val fillPaint = Paint()
        val strokePaint = Paint().apply {
            style = Paint.Style.STROKE
            color = COLOR_BORDER
            strokeWidth = 1f
        }
        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 18f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            color = if (isExecutive) Color.WHITE else COLOR_NAVY
        }
        val invHeadingPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 22f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            color = when {
                isExecutive -> Color.WHITE
                template == "modern" || isAura || isCorporate -> COLOR_BLUE
                else -> COLOR_NAVY
            }
            textAlign = Paint.Align.RIGHT
        }
        val bodyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = if (isExecutive) Color.parseColor("#DBEAFE") else COLOR_SLATE
            textSize = 10f
        }
        val darkBodyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_SLATE
            textSize = 10f
        }
        val boldDarkPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_NAVY
            textSize = 10f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val mutedPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = COLOR_MUTED
            textSize = 9f
        }

        // Template Header Band
        when {
            isExecutive -> {
                fillPaint.color = COLOR_NAVY
                canvas.drawRect(0f, 0f, 595f, 122f, fillPaint)
                fillPaint.color = COLOR_BLUE
                canvas.drawRect(0f, 122f, 595f, 127f, fillPaint)
            }
            isAura -> {
                fillPaint.color = COLOR_SOFT_BLUE
                canvas.drawRect(0f, 0f, 595f, 126f, fillPaint)
                fillPaint.color = COLOR_LIGHT_BLUE
                canvas.drawRect(0f, 0f, 10f, 126f, fillPaint)
                fillPaint.color = COLOR_BLUE
                canvas.drawRect(0f, 0f, 595f, 6f, fillPaint)
            }
            isCorporate -> {
                fillPaint.color = COLOR_BLUE
                canvas.drawRect(0f, 0f, 595f, 10f, fillPaint)
                strokePaint.color = COLOR_NAVY
                strokePaint.strokeWidth = 1.2f
                canvas.drawRect(32f, 26f, 563f, 126f, strokePaint)
                strokePaint.color = COLOR_BORDER
                strokePaint.strokeWidth = 1f
            }
            template == "classic" -> {
                fillPaint.color = COLOR_NAVY
                canvas.drawRect(0f, 0f, 595f, 12f, fillPaint)
            }
            template == "modern" -> {
                fillPaint.color = COLOR_BLUE
                canvas.drawRect(0f, 0f, 595f, 8f, fillPaint)
            }
        }

        canvas.drawText(profile.businessName.ifBlank { "NOVA BILL MAKER" }, 42f, 54f, titlePaint)
        canvas.drawText(profile.email, 42f, 72f, bodyPaint)
        if (profile.phone.isNotBlank()) canvas.drawText(profile.phone, 42f, 86f, bodyPaint)
        if (profile.taxId.isNotBlank()) canvas.drawText("Tax ID: ${profile.taxId}", 42f, 100f, bodyPaint)

        canvas.drawText("INVOICE", 553f, 54f, invHeadingPaint)
        val rightMetaPaint = Paint(bodyPaint).apply { textAlign = Paint.Align.RIGHT }
        canvas.drawText(invoice.invoiceNumber, 553f, 72f, rightMetaPaint)
        canvas.drawText("Status: ${invoice.status.uppercase()}", 553f, 86f, rightMetaPaint)
        canvas.drawText("Issued: ${invoice.issueDate}  Due: ${invoice.dueDate}", 553f, 100f, rightMetaPaint)

        val balanceDue = if (invoice.status == "paid") {
            0.0
        } else {
            InvoiceCalculator.roundCurrency((invoice.total - invoice.amountPaid).coerceAtLeast(0.0))
        }

        var y = 152f
        if (template == "modern" || isExecutive || isAura) {
            fillPaint.color = if (isAura) COLOR_SURFACE else COLOR_SOFT_BLUE
            canvas.drawRoundRect(42f, y - 14f, 553f, y + 62f, 6f, 6f, fillPaint)
        } else if (isCorporate) {
            canvas.drawRect(42f, y - 14f, 553f, y + 62f, strokePaint)
            canvas.drawLine(355f, y - 14f, 355f, y + 62f, strokePaint)
        } else {
            canvas.drawLine(42f, y - 16f, 553f, y - 16f, strokePaint)
        }

        val inset = if (template == "minimal" || template == "classic") 42f else 54f
        canvas.drawText("BILL TO", inset, y, mutedPaint)
        canvas.drawText(invoice.customerName, inset, y + 18f, boldDarkPaint)
        if (invoice.customerCompany.isNotBlank()) canvas.drawText(invoice.customerCompany, inset, y + 32f, darkBodyPaint)
        if (invoice.customerEmail.isNotBlank()) canvas.drawText(invoice.customerEmail, inset, y + 46f, darkBodyPaint)

        val rightAmountLabel = Paint(mutedPaint).apply { textAlign = Paint.Align.RIGHT }
        val rightAmountVal = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 18f
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            color = if (template == "classic" || template == "minimal") COLOR_NAVY else COLOR_BLUE
            textAlign = Paint.Align.RIGHT
        }
        canvas.drawText("AMOUNT DUE", 541f, y, rightAmountLabel)
        canvas.drawText(fmt(balanceDue, invoice.currency), 541f, y + 24f, rightAmountVal)
        canvas.drawText("Total: ${fmt(invoice.total, invoice.currency)}", 541f, y + 42f, Paint(darkBodyPaint).apply { textAlign = Paint.Align.RIGHT })

        // Table Header
        y += 88f
        val darkHeader = template == "classic" || isExecutive || isCorporate
        when {
            template == "classic" || isExecutive -> {
                fillPaint.color = COLOR_NAVY
                canvas.drawRect(42f, y - 16f, 553f, y + 8f, fillPaint)
            }
            isCorporate -> {
                fillPaint.color = COLOR_BLUE
                canvas.drawRect(42f, y - 16f, 553f, y + 8f, fillPaint)
            }
            isAura -> {
                fillPaint.color = COLOR_SOFT_BLUE
                canvas.drawRect(42f, y - 16f, 553f, y + 8f, fillPaint)
                fillPaint.color = COLOR_LIGHT_BLUE
                canvas.drawRect(42f, y + 6f, 553f, y + 8f, fillPaint)
            }
            template == "modern" -> {
                fillPaint.color = COLOR_SURFACE
                canvas.drawRect(42f, y - 16f, 553f, y + 8f, fillPaint)
                fillPaint.color = COLOR_BLUE
                canvas.drawRect(42f, y + 6f, 553f, y + 8f, fillPaint)
            }
            else -> canvas.drawLine(42f, y + 8f, 553f, y + 8f, Paint().apply { color = COLOR_NAVY; strokeWidth = 1f })
        }

        val thPaint = Paint(boldDarkPaint).apply { color = if (darkHeader) Color.WHITE else COLOR_NAVY; textSize = 9f }
        val thRight = Paint(thPaint).apply { textAlign = Paint.Align.RIGHT }
        canvas.drawText("DESCRIPTION", 52f, y, thPaint)
        canvas.drawText("QTY", 360f, y, thRight)
        canvas.drawText("UNIT PRICE", 448f, y, thRight)
        canvas.drawText("TOTAL", 543f, y, thRight)
        y += 28f

        val rightText = Paint(darkBodyPaint).apply { textAlign = Paint.Align.RIGHT }
        val rightBold = Paint(boldDarkPaint).apply { textAlign = Paint.Align.RIGHT }

        items.forEachIndexed { idx, item ->
            if (isCorporate && idx % 2 == 1) {
                fillPaint.color = COLOR_SURFACE
                canvas.drawRect(42f, y - 13f, 553f, y + 7f, fillPaint)
            }
            canvas.drawText(item.name.take(44), 52f, y, boldDarkPaint)
            canvas.drawText("${item.quantity}", 360f, y, rightText)
            canvas.drawText(fmt(item.unitPrice, invoice.currency), 448f, y, rightText)
            canvas.drawText(fmt(item.lineTotal, invoice.currency), 543f, y, rightBold)
            canvas.drawLine(42f, y + 8f, 553f, y + 8f, strokePaint)
            y += 24f
        }

        // Totals Block
        y += 18f
        canvas.drawText("Subtotal", 390f, y, darkBodyPaint)
        canvas.drawText(fmt(invoice.subtotal, invoice.currency), 543f, y, rightText)
        y += 18f
        if (invoice.discountAmount > 0.0) {
            canvas.drawText("Discount", 390f, y, darkBodyPaint)
            canvas.drawText("-${fmt(invoice.discountAmount, invoice.currency)}", 543f, y, rightText)
            y += 18f
        }
        canvas.drawText("${invoice.taxLabel} (${invoice.taxRate}%)", 390f, y, darkBodyPaint)
        canvas.drawText(fmt(invoice.taxAmount, invoice.currency), 543f, y, rightText)
        y += 24f

        fillPaint.color = if (template == "classic") COLOR_NAVY else COLOR_BLUE
        canvas.drawRoundRect(378f, y - 16f, 553f, y + 12f, 4f, 4f, fillPaint)
        val totalWhite = Paint(boldDarkPaint).apply { color = Color.WHITE; textSize = 11f }
        val totalWhiteRight = Paint(totalWhite).apply { textAlign = Paint.Align.RIGHT }
        canvas.drawText("TOTAL", 390f, y + 2f, totalWhite)
        canvas.drawText(fmt(invoice.total, invoice.currency), 543f, y + 2f, totalWhiteRight)

        if (isExecutive) {
            val sigY = (y + 56f).coerceAtMost(720f)
            canvas.drawLine(42f, sigY, 210f, sigY, Paint().apply { color = COLOR_NAVY; strokeWidth = 1f })
            canvas.drawText("Authorized signature${if (profile.ownerName.isNotBlank()) " — ${profile.ownerName}" else ""}", 42f, sigY + 14f, mutedPaint)
        }

        if (invoice.notes.isNotBlank() || invoice.paymentTerms.isNotBlank()) {
            val footerY = 740f
            canvas.drawLine(42f, footerY - 14f, 553f, footerY - 14f, strokePaint)
            if (invoice.notes.isNotBlank()) {
                canvas.drawText("NOTES", 42f, footerY, mutedPaint)
                canvas.drawText(invoice.notes.take(75), 42f, footerY + 14f, darkBodyPaint)
            }
            if (invoice.paymentTerms.isNotBlank()) {
                canvas.drawText("PAYMENT TERMS", 300f, footerY, mutedPaint)
                canvas.drawText(invoice.paymentTerms.take(55), 300f, footerY + 14f, darkBodyPaint)
            }
        }

        val centeredFooter = Paint(mutedPaint).apply { textAlign = Paint.Align.CENTER }
        canvas.drawText("Generated with NOVA BILL MAKER • ${profile.businessName}", 297.5f, 816f, centeredFooter)

        doc.finishPage(page)

        val dir = File(context.cacheDir, "invoices").apply { mkdirs() }
        val file = File(dir, "${invoice.invoiceNumber}.pdf")
        FileOutputStream(file).use { out -> doc.writeTo(out) }
        doc.close()
        return file
    }

    fun sharePdf(context: Context, file: File) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "application/pdf"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Share Invoice PDF"))
    }
}
