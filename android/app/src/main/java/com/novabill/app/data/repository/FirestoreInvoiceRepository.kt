package com.novabill.app.data.repository

import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.PersistentCacheSettings
import com.google.firebase.firestore.Query
import com.novabill.app.data.model.BusinessProfile
import com.novabill.app.data.model.CloudBackupRecord
import com.novabill.app.data.model.Customer
import com.novabill.app.data.model.Invoice
import com.novabill.app.data.model.InvoiceItem
import com.novabill.app.data.model.InvoiceTemplates
import com.novabill.app.data.model.Product
import com.novabill.app.data.model.SupportTicket
import com.novabill.app.domain.InvoiceCalculator
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate

data class RestoreSummary(
    val customersRestored: Int,
    val productsRestored: Int,
    val invoicesRestored: Int,
    val skippedExisting: Int,
)

class FirestoreInvoiceRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(FIRESTORE_DATABASE_ID),
) {
    companion object {
        // Matches firestoreDatabaseId in firebase-applet-config.json and src/lib/firebase.ts
        const val FIRESTORE_DATABASE_ID = "ai-studio-6bb2494f-df15-4c79-b243-b15fb1e4a800"
        private val VALID_ID_REGEX = Regex("^[a-zA-Z0-9_-]{1,128}$")

        @Volatile
        private var settingsApplied: Boolean = false
    }

    init {
        if (!settingsApplied) {
            synchronized(FirestoreInvoiceRepository::class.java) {
                if (!settingsApplied) {
                    try {
                        db.firestoreSettings = FirebaseFirestoreSettings.Builder()
                            .setLocalCacheSettings(PersistentCacheSettings.newBuilder().build())
                            .build()
                    } catch (_: IllegalStateException) {
                        // Firestore instance was already started; preserve existing cache settings.
                    } finally {
                        settingsApplied = true
                    }
                }
            }
        }
    }

    private fun requireValidUid(uid: String) {
        require(VALID_ID_REGEX.matches(uid)) { "Invalid user id." }
    }

    // ---------------- Business Profile ----------------
    suspend fun getBusinessProfile(uid: String): BusinessProfile? {
        requireValidUid(uid)
        val snap = db.collection("users").document(uid)
            .collection("profile").document("business")
            .get()
            .await()
        return snap.toObject(BusinessProfile::class.java)
    }

    suspend fun createBusinessProfile(uid: String, profile: BusinessProfile) {
        requireValidUid(uid)
        val cleanPrefix = profile.invoicePrefix.uppercase()
            .replace(Regex("[^A-Z0-9_-]"), "")
            .take(16)
            .ifEmpty { "INV" }
        val safeTemplate = if (InvoiceTemplates.FREE.contains(profile.pdfTemplate)) {
            profile.pdfTemplate
        } else {
            "modern"
        }
        val payload = hashMapOf<String, Any>(
            "ownerId" to uid,
            "businessName" to profile.businessName.trim().take(120),
            "ownerName" to profile.ownerName.trim().take(100),
            "email" to profile.email.trim().take(160),
            "phone" to profile.phone.trim().take(40),
            "address" to profile.address.trim().take(300),
            "taxId" to profile.taxId.trim().take(60),
            "website" to profile.website.trim().take(200),
            "currency" to profile.currency.ifBlank { "USD" },
            "invoicePrefix" to cleanPrefix,
            "nextInvoiceNumber" to profile.nextInvoiceNumber.coerceIn(1L, 9999999L),
            "defaultTaxLabel" to profile.defaultTaxLabel.trim().take(24).ifEmpty { "TAX" },
            "defaultTaxRate" to profile.defaultTaxRate.coerceIn(0.0, 100.0),
            "defaultPaymentTerms" to profile.defaultPaymentTerms.trim().take(500),
            "defaultNotes" to profile.defaultNotes.trim().take(500),
            "themeMode" to if (profile.themeMode == "dark") "dark" else "light",
            "pdfTemplate" to safeTemplate,
            "subscriptionPlan" to "trial",
            "trialEndsAt" to profile.trialEndsAt,
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp(),
        )
        db.collection("users").document(uid)
            .collection("profile").document("business")
            .set(payload)
            .await()
    }

    suspend fun updateBusinessProfile(uid: String, profile: BusinessProfile) {
        requireValidUid(uid)
        val cleanPrefix = profile.invoicePrefix.uppercase()
            .replace(Regex("[^A-Z0-9_-]"), "")
            .take(16)
            .ifEmpty { "INV" }
        val payload = hashMapOf<String, Any>(
            "businessName" to profile.businessName.trim().take(120),
            "ownerName" to profile.ownerName.trim().take(100),
            "email" to profile.email.trim().take(160),
            "phone" to profile.phone.trim().take(40),
            "address" to profile.address.trim().take(300),
            "taxId" to profile.taxId.trim().take(60),
            "website" to profile.website.trim().take(200),
            "currency" to profile.currency.ifBlank { "USD" },
            "invoicePrefix" to cleanPrefix,
            "nextInvoiceNumber" to profile.nextInvoiceNumber.coerceIn(1L, 9999999L),
            "defaultTaxLabel" to profile.defaultTaxLabel.trim().take(24).ifEmpty { "TAX" },
            "defaultTaxRate" to profile.defaultTaxRate.coerceIn(0.0, 100.0),
            "defaultPaymentTerms" to profile.defaultPaymentTerms.trim().take(500),
            "defaultNotes" to profile.defaultNotes.trim().take(500),
            "themeMode" to if (profile.themeMode == "dark") "dark" else "light",
            "pdfTemplate" to if (InvoiceTemplates.isValid(profile.pdfTemplate)) profile.pdfTemplate else "modern",
            "updatedAt" to FieldValue.serverTimestamp(),
        )
        db.collection("users").document(uid)
            .collection("profile").document("business")
            .update(payload)
            .await()
    }

    // ---------------- Customers ----------------
    private fun customerMutableFields(customer: Customer): HashMap<String, Any> {
        val trimmedName = customer.name.trim().take(120)
        require(trimmedName.isNotEmpty()) { "Customer name is required." }
        return hashMapOf(
            "name" to trimmedName,
            "company" to customer.company.trim().take(120),
            "email" to customer.email.trim().take(160),
            "phone" to customer.phone.trim().take(40),
            "address" to customer.address.trim().take(300),
            "taxId" to customer.taxId.trim().take(60),
            "notes" to customer.notes.trim().take(400),
            "updatedAt" to FieldValue.serverTimestamp(),
        )
    }

    suspend fun createCustomer(uid: String, customer: Customer): String {
        requireValidUid(uid)
        val id = if (customer.id.isBlank()) {
            "cust_${System.currentTimeMillis()}"
        } else {
            require(VALID_ID_REGEX.matches(customer.id)) {
                "Customer id must be 1-128 characters matching [a-zA-Z0-9_-]."
            }
            customer.id
        }
        val payload = hashMapOf<String, Any>(
            "id" to id,
            "ownerId" to uid,
            "createdAt" to FieldValue.serverTimestamp(),
        )
        payload.putAll(customerMutableFields(customer))
        db.collection("users").document(uid)
            .collection("customers").document(id)
            .set(payload)
            .await()
        return id
    }

    suspend fun updateCustomer(uid: String, customer: Customer) {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(customer.id)) {
            "Valid existing customer id (1-128 chars matching [a-zA-Z0-9_-]) is required for updates."
        }
        db.collection("users").document(uid)
            .collection("customers").document(customer.id)
            .update(customerMutableFields(customer))
            .await()
    }

    suspend fun deleteCustomer(uid: String, customerId: String) {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(customerId)) { "Invalid customer id." }
        db.collection("users").document(uid)
            .collection("customers").document(customerId)
            .delete()
            .await()
    }

    suspend fun listCustomers(uid: String): List<Customer> {
        requireValidUid(uid)
        return db.collection("users").document(uid)
            .collection("customers")
            .whereEqualTo("ownerId", uid)
            .limit(200)
            .get()
            .await()
            .toObjects(Customer::class.java)
            .sortedBy { it.name.lowercase() }
    }

    // ---------------- Products ----------------
    private fun productMutableFields(product: Product): HashMap<String, Any> {
        val trimmedName = product.name.trim().take(120)
        require(trimmedName.isNotEmpty()) { "Product or service name is required." }
        require(product.unitPrice.isFinite() && product.unitPrice >= 0.0) {
            "Unit price must be a non-negative finite number."
        }
        return hashMapOf(
            "name" to trimmedName,
            "description" to product.description.trim().take(400),
            "sku" to product.sku.trim().take(40),
            "unitPrice" to InvoiceCalculator.roundCurrency(product.unitPrice),
            "unit" to product.unit.trim().take(24).ifEmpty { "unit" },
            "defaultTaxRate" to product.defaultTaxRate.coerceIn(0.0, 100.0),
            "updatedAt" to FieldValue.serverTimestamp(),
        )
    }

    suspend fun createProduct(uid: String, product: Product): String {
        requireValidUid(uid)
        val id = if (product.id.isBlank()) {
            "prod_${System.currentTimeMillis()}"
        } else {
            require(VALID_ID_REGEX.matches(product.id)) { "Invalid product id." }
            product.id
        }
        val payload = hashMapOf<String, Any>(
            "id" to id,
            "ownerId" to uid,
            "createdAt" to FieldValue.serverTimestamp(),
        )
        payload.putAll(productMutableFields(product))
        db.collection("users").document(uid)
            .collection("products").document(id)
            .set(payload)
            .await()
        return id
    }

    suspend fun updateProduct(uid: String, product: Product) {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(product.id)) { "Valid existing product id is required." }
        db.collection("users").document(uid)
            .collection("products").document(product.id)
            .update(productMutableFields(product))
            .await()
    }

    suspend fun deleteProduct(uid: String, productId: String) {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(productId)) { "Invalid product id." }
        db.collection("users").document(uid)
            .collection("products").document(productId)
            .delete()
            .await()
    }

    suspend fun listProducts(uid: String): List<Product> {
        requireValidUid(uid)
        return db.collection("users").document(uid)
            .collection("products")
            .whereEqualTo("ownerId", uid)
            .limit(200)
            .get()
            .await()
            .toObjects(Product::class.java)
            .sortedBy { it.name.lowercase() }
    }

    // ---------------- Invoices ----------------
    suspend fun listInvoices(uid: String): List<Invoice> {
        requireValidUid(uid)
        return db.collection("users").document(uid)
            .collection("invoices")
            .whereEqualTo("ownerId", uid)
            .limit(250)
            .get()
            .await()
            .toObjects(Invoice::class.java)
            .sortedWith(compareByDescending<Invoice> { it.issueDate }.thenByDescending { it.invoiceNumber })
    }

    suspend fun fetchInvoiceItems(uid: String, invoiceId: String): List<InvoiceItem> {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(invoiceId)) { "Invalid invoice id." }
        return db.collection("users").document(uid)
            .collection("invoices").document(invoiceId)
            .collection("items")
            .whereEqualTo("ownerId", uid)
            .orderBy("sortOrder", Query.Direction.ASCENDING)
            .get()
            .await()
            .toObjects(InvoiceItem::class.java)
    }

    suspend fun updateInvoiceStatus(uid: String, invoice: Invoice, nextStatus: String) {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(invoice.id)) { "Invalid invoice id." }
        require(nextStatus in setOf("draft", "sent", "paid", "overdue", "cancelled")) {
            "Unsupported invoice status."
        }
        val nextAmountPaid = when (nextStatus) {
            "paid" -> InvoiceCalculator.roundCurrency(invoice.total)
            "draft" -> 0.0
            else -> InvoiceCalculator.normalizeAmountPaid(nextStatus, invoice.amountPaid, invoice.total)
        }
        db.collection("users").document(uid)
            .collection("invoices").document(invoice.id)
            .update(
                mapOf(
                    "status" to nextStatus,
                    "amountPaid" to nextAmountPaid,
                    "updatedAt" to FieldValue.serverTimestamp(),
                ),
            )
            .await()
    }

    suspend fun deleteDraftInvoice(uid: String, invoiceId: String) {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(invoiceId)) { "Invalid invoice id." }
        val invoiceRef = db.collection("users").document(uid)
            .collection("invoices").document(invoiceId)
        val items = invoiceRef.collection("items").get().await()
        val batch = db.batch()
        items.documents.forEach { batch.delete(it.reference) }
        batch.delete(invoiceRef)
        batch.commit().await()
    }

    suspend fun createInvoiceWithItems(
        uid: String,
        invoice: Invoice,
        items: List<InvoiceItem>,
        nextSequenceNumber: Long,
    ) {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(invoice.id)) { "Invalid invoice id." }
        require(invoice.status in setOf("draft", "sent", "paid")) {
            "New invoice status must be draft, sent, or paid."
        }
        require(invoice.dueDate >= invoice.issueDate) {
            "Invoice dueDate must be on or after issueDate."
        }
        require(InvoiceTemplates.isValid(invoice.template)) {
            "Unsupported invoice template."
        }
        InvoiceCalculator.validateLineItems(items)

        val normalizedDiscountType = InvoiceCalculator.normalizeDiscountType(invoice.discountType)
        val normalizedTaxRate = if (invoice.taxRate.isFinite()) {
            InvoiceCalculator.roundCurrency(invoice.taxRate.coerceIn(0.0, 100.0))
        } else {
            0.0
        }
        val totals = InvoiceCalculator.calculate(
            items = items,
            discountType = normalizedDiscountType,
            discountValue = invoice.discountValue,
            taxRate = normalizedTaxRate,
            amountPaid = invoice.amountPaid,
            status = invoice.status,
        )
        val normalizedDiscountValue = InvoiceCalculator.normalizeDiscountValue(
            discountType = normalizedDiscountType,
            discountValue = invoice.discountValue,
            subtotal = totals.subtotal,
        )
        val normalizedAmountPaid = InvoiceCalculator.normalizeAmountPaid(
            status = invoice.status,
            amountPaid = invoice.amountPaid,
            total = totals.total,
        )

        val batch = db.batch()
        val invoiceRef = db.collection("users").document(uid)
            .collection("invoices").document(invoice.id)

        val header = hashMapOf<String, Any>(
            "id" to invoice.id,
            "ownerId" to uid,
            "invoiceNumber" to invoice.invoiceNumber,
            "customerId" to invoice.customerId,
            "customerName" to invoice.customerName,
            "customerCompany" to invoice.customerCompany,
            "customerEmail" to invoice.customerEmail,
            "customerPhone" to invoice.customerPhone,
            "customerAddress" to invoice.customerAddress,
            "customerTaxId" to invoice.customerTaxId,
            "issueDate" to invoice.issueDate,
            "dueDate" to invoice.dueDate,
            "status" to invoice.status,
            "currency" to invoice.currency,
            "subtotal" to totals.subtotal,
            "discountType" to normalizedDiscountType,
            "discountValue" to normalizedDiscountValue,
            "discountAmount" to totals.discountAmount,
            "taxLabel" to invoice.taxLabel,
            "taxRate" to normalizedTaxRate,
            "taxAmount" to totals.taxAmount,
            "total" to totals.total,
            "amountPaid" to normalizedAmountPaid,
            "notes" to invoice.notes,
            "paymentTerms" to invoice.paymentTerms,
            "template" to invoice.template,
            "itemsCount" to items.size,
            "itemsSummary" to items.take(3).joinToString(", ") { it.name }.take(240),
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp(),
        )
        batch.set(invoiceRef, header)

        items.forEachIndexed { idx, item ->
            val itemRef = invoiceRef.collection("items").document(item.id)
            batch.set(
                itemRef,
                hashMapOf<String, Any>(
                    "id" to item.id,
                    "ownerId" to uid,
                    "productId" to item.productId,
                    "name" to item.name,
                    "description" to item.description,
                    "quantity" to item.quantity,
                    "unit" to item.unit,
                    "unitPrice" to item.unitPrice,
                    "lineTotal" to InvoiceCalculator.roundCurrency(item.quantity * item.unitPrice),
                    "sortOrder" to idx,
                ),
            )
        }

        val profileRef = db.collection("users").document(uid)
            .collection("profile").document("business")
        batch.update(
            profileRef,
            mapOf(
                "nextInvoiceNumber" to nextSequenceNumber.coerceIn(1L, 9999999L),
                "updatedAt" to FieldValue.serverTimestamp(),
            ),
        )

        batch.commit().await()
    }

    // ---------------- Cloud Backups (Premium create, Owner read/restore) ----------------
    suspend fun listCloudBackups(uid: String): List<CloudBackupRecord> {
        requireValidUid(uid)
        return db.collection("users").document(uid)
            .collection("backups")
            .whereEqualTo("ownerId", uid)
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(20)
            .get()
            .await()
            .toObjects(CloudBackupRecord::class.java)
    }

    suspend fun saveCloudBackup(uid: String, record: CloudBackupRecord) {
        requireValidUid(uid)
        val id = record.id.ifBlank { "bkp_${System.currentTimeMillis()}" }
        require(VALID_ID_REGEX.matches(id)) { "Invalid backup id." }
        val payload = hashMapOf<String, Any>(
            "id" to id,
            "ownerId" to uid,
            "label" to record.label.trim().take(120).ifEmpty { "Cloud snapshot" },
            "deviceLabel" to record.deviceLabel.trim().take(80).ifEmpty { "Android" },
            "checksumSha256" to record.checksumSha256.take(64),
            "customersCount" to record.customersCount.coerceAtLeast(0L),
            "productsCount" to record.productsCount.coerceAtLeast(0L),
            "invoicesCount" to record.invoicesCount.coerceAtLeast(0L),
            "payloadSizeBytes" to record.payloadSizeBytes.coerceAtLeast(2L),
            "payloadJson" to record.payloadJson,
            "createdAt" to FieldValue.serverTimestamp(),
        )
        db.collection("users").document(uid)
            .collection("backups").document(id)
            .set(payload)
            .await()
    }

    suspend fun deleteCloudBackup(uid: String, backupId: String) {
        requireValidUid(uid)
        require(VALID_ID_REGEX.matches(backupId)) { "Invalid backup id." }
        db.collection("users").document(uid)
            .collection("backups").document(backupId)
            .delete()
            .await()
    }

    // ---------------- Priority Support Tickets (Premium create, Owner read) ----------------
    suspend fun listSupportTickets(uid: String): List<SupportTicket> {
        requireValidUid(uid)
        return db.collection("users").document(uid)
            .collection("supportTickets")
            .whereEqualTo("ownerId", uid)
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(30)
            .get()
            .await()
            .toObjects(SupportTicket::class.java)
    }

    suspend fun createSupportTicket(uid: String, ticket: SupportTicket) {
        requireValidUid(uid)
        val id = ticket.id.ifBlank { "tkt_${System.currentTimeMillis()}" }
        require(VALID_ID_REGEX.matches(id)) { "Invalid ticket id." }
        val payload = hashMapOf<String, Any>(
            "id" to id,
            "ownerId" to uid,
            "subject" to ticket.subject.trim().take(140),
            "category" to if (ticket.category in setOf("billing", "templates", "sync", "technical", "general")) {
                ticket.category
            } else {
                "general"
            },
            "priority" to "priority",
            "message" to ticket.message.trim().take(2000),
            "status" to "open",
            "createdAt" to FieldValue.serverTimestamp(),
        )
        db.collection("users").document(uid)
            .collection("supportTickets").document(id)
            .set(payload)
            .await()
    }

    // ---------------- JSON Backup / Restore (Web v2 compatible) ----------------
    suspend fun buildBackupJson(
        uid: String,
        profile: BusinessProfile,
        customers: List<Customer>,
        products: List<Product>,
        invoices: List<Invoice>,
    ): String {
        val customersArr = JSONArray()
        customers.forEach { c ->
            customersArr.put(
                JSONObject()
                    .put("id", c.id)
                    .put("ownerId", uid)
                    .put("name", c.name)
                    .put("company", c.company)
                    .put("email", c.email)
                    .put("phone", c.phone)
                    .put("address", c.address)
                    .put("taxId", c.taxId)
                    .put("notes", c.notes),
            )
        }
        val productsArr = JSONArray()
        products.forEach { p ->
            productsArr.put(
                JSONObject()
                    .put("id", p.id)
                    .put("ownerId", uid)
                    .put("name", p.name)
                    .put("description", p.description)
                    .put("sku", p.sku)
                    .put("unitPrice", p.unitPrice)
                    .put("unit", p.unit)
                    .put("defaultTaxRate", p.defaultTaxRate),
            )
        }
        val invoicesArr = JSONArray()
        for (inv in invoices) {
            val items = try {
                fetchInvoiceItems(uid, inv.id)
            } catch (_: Exception) {
                emptyList()
            }
            val itemsArr = JSONArray()
            items.forEach { it ->
                itemsArr.put(
                    JSONObject()
                        .put("id", it.id)
                        .put("ownerId", uid)
                        .put("productId", it.productId)
                        .put("name", it.name)
                        .put("description", it.description)
                        .put("quantity", it.quantity)
                        .put("unit", it.unit)
                        .put("unitPrice", it.unitPrice)
                        .put("lineTotal", it.lineTotal)
                        .put("sortOrder", it.sortOrder),
                )
            }
            invoicesArr.put(
                JSONObject()
                    .put("id", inv.id)
                    .put("ownerId", uid)
                    .put("invoiceNumber", inv.invoiceNumber)
                    .put("customerId", inv.customerId)
                    .put("customerName", inv.customerName)
                    .put("customerCompany", inv.customerCompany)
                    .put("customerEmail", inv.customerEmail)
                    .put("customerPhone", inv.customerPhone)
                    .put("customerAddress", inv.customerAddress)
                    .put("customerTaxId", inv.customerTaxId)
                    .put("issueDate", inv.issueDate)
                    .put("dueDate", inv.dueDate)
                    .put("status", inv.status)
                    .put("currency", inv.currency)
                    .put("subtotal", inv.subtotal)
                    .put("discountType", inv.discountType)
                    .put("discountValue", inv.discountValue)
                    .put("discountAmount", inv.discountAmount)
                    .put("taxLabel", inv.taxLabel)
                    .put("taxRate", inv.taxRate)
                    .put("taxAmount", inv.taxAmount)
                    .put("total", inv.total)
                    .put("amountPaid", inv.amountPaid)
                    .put("notes", inv.notes)
                    .put("paymentTerms", inv.paymentTerms)
                    .put("template", inv.template)
                    .put("items", itemsArr),
            )
        }

        val profileObj = JSONObject()
            .put("ownerId", uid)
            .put("businessName", profile.businessName)
            .put("currency", profile.currency)
            .put("invoicePrefix", profile.invoicePrefix)
            .put("nextInvoiceNumber", profile.nextInvoiceNumber)
            .put("defaultTaxLabel", profile.defaultTaxLabel)
            .put("defaultTaxRate", profile.defaultTaxRate)
            .put("pdfTemplate", profile.pdfTemplate)

        return JSONObject()
            .put("version", 2)
            .put("exportedAt", Instant.now().toString())
            .put("app", "NOVA BILL MAKER")
            .put("profile", profileObj)
            .put("customers", customersArr)
            .put("products", productsArr)
            .put("invoices", invoicesArr)
            .toString()
    }

    suspend fun restoreFromBackupJson(
        uid: String,
        rawJson: String,
        existingCustomerIds: Set<String>,
        existingProductIds: Set<String>,
        existingInvoiceIds: Set<String>,
        nextSequenceNumber: Long,
        isPremium: Boolean,
    ): RestoreSummary {
        val root = JSONObject(rawJson)
        require(root.optString("app") == "NOVA BILL MAKER") {
            "Backup file does not belong to NOVA BILL MAKER."
        }
        var customersRestored = 0
        var productsRestored = 0
        var invoicesRestored = 0
        var skipped = 0
        var seq = nextSequenceNumber

        val custArr = root.optJSONArray("customers") ?: JSONArray()
        val validCustomerIds = existingCustomerIds.toMutableSet()
        for (i in 0 until minOf(custArr.length(), 200)) {
            val o = custArr.optJSONObject(i) ?: continue
            val name = o.optString("name").trim()
            if (name.isEmpty()) continue
            val id = o.optString("id").ifBlank { "cust_${System.currentTimeMillis()}_$i" }
            if (!VALID_ID_REGEX.matches(id)) continue
            if (validCustomerIds.contains(id)) {
                skipped++
                continue
            }
            createCustomer(
                uid,
                Customer(
                    id = id,
                    ownerId = uid,
                    name = name,
                    company = o.optString("company"),
                    email = o.optString("email"),
                    phone = o.optString("phone"),
                    address = o.optString("address"),
                    taxId = o.optString("taxId"),
                    notes = o.optString("notes"),
                ),
            )
            validCustomerIds.add(id)
            customersRestored++
        }

        val prodArr = root.optJSONArray("products") ?: JSONArray()
        for (i in 0 until minOf(prodArr.length(), 200)) {
            val o = prodArr.optJSONObject(i) ?: continue
            val name = o.optString("name").trim()
            if (name.isEmpty()) continue
            val id = o.optString("id").ifBlank { "prod_${System.currentTimeMillis()}_$i" }
            if (!VALID_ID_REGEX.matches(id)) continue
            if (existingProductIds.contains(id)) {
                skipped++
                continue
            }
            createProduct(
                uid,
                Product(
                    id = id,
                    ownerId = uid,
                    name = name,
                    description = o.optString("description"),
                    sku = o.optString("sku"),
                    unitPrice = o.optDouble("unitPrice", 0.0).coerceAtLeast(0.0),
                    unit = o.optString("unit", "unit"),
                    defaultTaxRate = o.optDouble("defaultTaxRate", 0.0).coerceIn(0.0, 100.0),
                ),
            )
            productsRestored++
        }

        val invArr = root.optJSONArray("invoices") ?: JSONArray()
        val today = LocalDate.now().toString()
        for (i in 0 until minOf(invArr.length(), 200)) {
            val o = invArr.optJSONObject(i) ?: continue
            val invNum = o.optString("invoiceNumber").trim()
            val custName = o.optString("customerName").trim()
            if (invNum.isEmpty() || custName.isEmpty()) continue
            val invId = o.optString("id").ifBlank { "inv_${System.currentTimeMillis()}_$i" }
            if (!VALID_ID_REGEX.matches(invId)) continue
            if (existingInvoiceIds.contains(invId)) {
                skipped++
                continue
            }
            val rawTemplate = o.optString("template", "modern")
            val safeTemplate = when {
                !InvoiceTemplates.isValid(rawTemplate) -> "modern"
                InvoiceTemplates.isPremium(rawTemplate) && !isPremium -> "modern"
                else -> rawTemplate
            }
            val rawItems = o.optJSONArray("items") ?: JSONArray()
            val items = mutableListOf<InvoiceItem>()
            for (j in 0 until rawItems.length()) {
                val itObj = rawItems.optJSONObject(j) ?: continue
                items.add(
                    InvoiceItem(
                        id = itObj.optString("id").ifBlank { "item_${invId}_$j" },
                        ownerId = uid,
                        productId = itObj.optString("productId"),
                        name = itObj.optString("name", "Line item"),
                        description = itObj.optString("description"),
                        quantity = itObj.optDouble("quantity", 1.0).coerceAtLeast(0.01),
                        unit = itObj.optString("unit", "unit"),
                        unitPrice = itObj.optDouble("unitPrice", 0.0).coerceAtLeast(0.0),
                        sortOrder = j,
                    ),
                )
            }
            if (items.isEmpty()) {
                items.add(
                    InvoiceItem(
                        id = "item_${invId}_0",
                        ownerId = uid,
                        name = o.optString("itemsSummary", "Restored item"),
                        quantity = 1.0,
                        unit = "unit",
                        unitPrice = o.optDouble("subtotal", o.optDouble("total", 0.0)).coerceAtLeast(0.0),
                        sortOrder = 0,
                    ),
                )
            }
            val issueDate = o.optString("issueDate").ifBlank { today }
            val dueDate = o.optString("dueDate").let { if (it >= issueDate) it else issueDate }
            val rawStatus = o.optString("status", "draft")
            val safeStatus = if (rawStatus in setOf("draft", "sent", "paid")) rawStatus else "draft"
            val rawCustId = o.optString("customerId", "walk_in")
            val safeCustId = if (rawCustId != "walk_in" && validCustomerIds.contains(rawCustId)) rawCustId else "walk_in"

            createInvoiceWithItems(
                uid = uid,
                invoice = Invoice(
                    id = invId,
                    ownerId = uid,
                    invoiceNumber = invNum,
                    customerId = safeCustId,
                    customerName = custName,
                    customerCompany = o.optString("customerCompany"),
                    customerEmail = o.optString("customerEmail"),
                    customerPhone = o.optString("customerPhone"),
                    customerAddress = o.optString("customerAddress"),
                    customerTaxId = o.optString("customerTaxId"),
                    issueDate = issueDate,
                    dueDate = dueDate,
                    status = safeStatus,
                    currency = o.optString("currency", "USD"),
                    discountType = o.optString("discountType", "percent"),
                    discountValue = o.optDouble("discountValue", 0.0),
                    taxLabel = o.optString("taxLabel", "TAX"),
                    taxRate = o.optDouble("taxRate", 0.0),
                    amountPaid = o.optDouble("amountPaid", 0.0),
                    notes = o.optString("notes"),
                    paymentTerms = o.optString("paymentTerms"),
                    template = safeTemplate,
                ),
                items = items,
                nextSequenceNumber = ++seq,
            )
            invoicesRestored++
        }

        return RestoreSummary(customersRestored, productsRestored, invoicesRestored, skipped)
    }
}
