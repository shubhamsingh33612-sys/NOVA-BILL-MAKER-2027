package com.novabill.app.data.model

import com.google.firebase.Timestamp

object InvoiceTemplates {
    val FREE = listOf("modern", "classic", "minimal")
    val PREMIUM = listOf("executive", "aura", "corporate")
    val ALL = FREE + PREMIUM

    data class TemplateMeta(
        val id: String,
        val label: String,
        val edition: AppEdition,
        val description: String,
    )

    val CATALOG = listOf(
        TemplateMeta("modern", "Modern", AppEdition.FREE, "Electric Blue bar and clean card summary"),
        TemplateMeta("classic", "Classic", AppEdition.FREE, "Executive navy masthead and table header"),
        TemplateMeta("minimal", "Minimal", AppEdition.FREE, "Hairline layout built for fast reading"),
        TemplateMeta("executive", "Executive Suite", AppEdition.PREMIUM, "Full navy header band and signature line"),
        TemplateMeta("aura", "Aura Fusion", AppEdition.PREMIUM, "Light Blue #60A5FA wash header and split card"),
        TemplateMeta("corporate", "Corporate Ledger", AppEdition.PREMIUM, "Bordered ledger grid and remittance layout"),
    )

    fun isPremium(templateId: String): Boolean = PREMIUM.contains(templateId)
    fun isValid(templateId: String): Boolean = ALL.contains(templateId)
}

enum class AppEdition(val wireName: String) {
    FREE("free"),
    PREMIUM("premium"),
}

enum class EntitlementStatus(val wireName: String) {
    ACTIVE("active"),
    EXPIRED("expired"),
    CANCELLED("cancelled"),
}

data class SubscriptionEntitlement(
    val ownerId: String = "",
    val edition: AppEdition = AppEdition.FREE,
    val status: EntitlementStatus = EntitlementStatus.EXPIRED,
    val isPremium: Boolean = false,
    val hasHadSubscription: Boolean = false,
    val provider: String = "none",
    val productId: String = "",
    val currentPeriodEnd: String = "",
    val cancelAtPeriodEnd: Boolean = false,
    val verifiedAt: String = "",
    val billingConfigured: Boolean = false,
    val paymentMode: String = "unconfigured",
    val razorpayConfigured: Boolean = false,
    val googlePlayConfigured: Boolean = false,
    val stripeConfigured: Boolean = false,
    val source: String = "fallback",
)

data class BillingTransaction(
    val id: String = "",
    val ownerId: String = "",
    val provider: String = "razorpay",
    val productId: String = "",
    val cycle: String = "monthly",
    val referenceId: String = "",
    val orderId: String = "",
    val amountInr: Double = 0.0,
    val amountMinor: Long = 0L,
    val currency: String = "INR",
    val status: String = "verified",
    val mode: String = "test",
    val createdAt: String = "",
)

data class CloudBackupRecord(
    val id: String = "",
    val ownerId: String = "",
    val label: String = "",
    val deviceLabel: String = "Android",
    val checksumSha256: String = "",
    val customersCount: Long = 0L,
    val productsCount: Long = 0L,
    val invoicesCount: Long = 0L,
    val payloadSizeBytes: Long = 0L,
    val payloadJson: String = "",
    val createdAt: Timestamp? = null,
)

data class SupportTicket(
    val id: String = "",
    val ownerId: String = "",
    val subject: String = "",
    val category: String = "general",
    val priority: String = "priority",
    val message: String = "",
    val status: String = "open",
    val createdAt: Timestamp? = null,
)

data class AgingBucket(
    val count: Int = 0,
    val amount: Double = 0.0,
)

data class CustomerConcentration(
    val name: String = "",
    val totalBilled: Double = 0.0,
    val invoices: Int = 0,
    val revenueSharePct: Double = 0.0,
)

data class TaxLiabilityRow(
    val label: String = "",
    val rate: Double = 0.0,
    val taxAmount: Double = 0.0,
)

data class ServerAnalyticsResult(
    val year: String = "all",
    val activeInvoiceCount: Int = 0,
    val paidInvoiceCount: Int = 0,
    val grossBilled: Double = 0.0,
    val totalCollected: Double = 0.0,
    val outstanding: Double = 0.0,
    val totalDiscounted: Double = 0.0,
    val collectionRate: Double = 0.0,
    val averageInvoiceValue: Double = 0.0,
    val agingCurrent: AgingBucket = AgingBucket(),
    val aging1to30: AgingBucket = AgingBucket(),
    val aging31to60: AgingBucket = AgingBucket(),
    val aging61to90: AgingBucket = AgingBucket(),
    val aging90plus: AgingBucket = AgingBucket(),
    val topCustomers: List<CustomerConcentration> = emptyList(),
    val taxBreakdown: List<TaxLiabilityRow> = emptyList(),
)

data class BusinessProfile(
    val ownerId: String = "",
    val businessName: String = "",
    val ownerName: String = "",
    val email: String = "",
    val phone: String = "",
    val address: String = "",
    val taxId: String = "",
    val website: String = "",
    val currency: String = "USD",
    val invoicePrefix: String = "INV",
    val nextInvoiceNumber: Long = 1001L,
    val defaultTaxLabel: String = "TAX",
    val defaultTaxRate: Double = 0.0,
    val defaultPaymentTerms: String = "Payment due within 14 days.",
    val defaultNotes: String = "Thank you for your business.",
    val themeMode: String = "light",
    val pdfTemplate: String = "modern",
    val subscriptionPlan: String = "trial",
    val trialEndsAt: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null,
)

data class Customer(
    val id: String = "",
    val ownerId: String = "",
    val name: String = "",
    val company: String = "",
    val email: String = "",
    val phone: String = "",
    val address: String = "",
    val taxId: String = "",
    val notes: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null,
)

data class Product(
    val id: String = "",
    val ownerId: String = "",
    val name: String = "",
    val description: String = "",
    val sku: String = "",
    val unitPrice: Double = 0.0,
    val unit: String = "unit",
    val defaultTaxRate: Double = 0.0,
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null,
)

data class InvoiceItem(
    val id: String = "",
    val ownerId: String = "",
    val productId: String = "",
    val name: String = "",
    val description: String = "",
    val quantity: Double = 1.0,
    val unit: String = "unit",
    val unitPrice: Double = 0.0,
    val lineTotal: Double = 0.0,
    val sortOrder: Int = 0,
)

data class Invoice(
    val id: String = "",
    val ownerId: String = "",
    val invoiceNumber: String = "",
    val customerId: String = "walk_in",
    val customerName: String = "",
    val customerCompany: String = "",
    val customerEmail: String = "",
    val customerPhone: String = "",
    val customerAddress: String = "",
    val customerTaxId: String = "",
    val issueDate: String = "",
    val dueDate: String = "",
    val status: String = "draft",
    val currency: String = "USD",
    val subtotal: Double = 0.0,
    val discountType: String = "percent",
    val discountValue: Double = 0.0,
    val discountAmount: Double = 0.0,
    val taxLabel: String = "TAX",
    val taxRate: Double = 0.0,
    val taxAmount: Double = 0.0,
    val total: Double = 0.0,
    val amountPaid: Double = 0.0,
    val notes: String = "",
    val paymentTerms: String = "",
    val template: String = "modern",
    val itemsCount: Int = 0,
    val itemsSummary: String = "",
    val createdAt: Timestamp? = null,
    val updatedAt: Timestamp? = null,
)
