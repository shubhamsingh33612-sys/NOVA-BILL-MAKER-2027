package com.novabill.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.novabill.app.billing.SubscriptionManager
import com.novabill.app.data.model.BusinessProfile
import com.novabill.app.data.model.Customer
import com.novabill.app.data.model.Invoice
import com.novabill.app.data.model.InvoiceItem
import com.novabill.app.data.model.InvoiceTemplates
import com.novabill.app.data.model.Product
import com.novabill.app.data.model.SubscriptionEntitlement
import com.novabill.app.domain.InvoiceCalculator
import com.novabill.app.ui.theme.NovaBlue
import com.novabill.app.ui.theme.NovaBorder
import com.novabill.app.ui.theme.NovaNavy
import com.novabill.app.ui.theme.NovaSky
import com.novabill.app.ui.theme.NovaSurface
import java.time.LocalDate

@Composable
fun AuthScreen(
    signingIn: Boolean,
    error: String?,
    onGoogleSignIn: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.White)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            text = "NOVA BILL MAKER",
            fontSize = 28.sp,
            fontWeight = FontWeight.Bold,
            color = NovaNavy,
        )
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            text = "Aura Fusion Billing & Invoicing",
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            color = NovaBlue,
        )
        Spacer(modifier = Modifier.height(14.dp))
        Text(
            text = "Sign in with Google via Credential Manager to access your isolated cloud workspace, Free and Premium PDF templates, and offline-ready invoicing.",
            style = MaterialTheme.typography.bodyMedium,
            color = Color(0xFF475569),
        )
        Spacer(modifier = Modifier.height(24.dp))
        if (!error.isNullOrBlank()) {
            Card(
                modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp),
                colors = CardDefaults.cardColors(containerColor = Color(0xFFFEF2F2)),
                border = BorderStroke(1.dp, Color(0xFFFECACA)),
            ) {
                Text(
                    text = error,
                    modifier = Modifier.padding(12.dp),
                    color = Color(0xFFB91C1C),
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        Button(
            onClick = onGoogleSignIn,
            enabled = !signingIn,
            modifier = Modifier.fillMaxWidth().height(48.dp),
            shape = RoundedCornerShape(10.dp),
            colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
        ) {
            if (signingIn) {
                CircularProgressIndicator(
                    modifier = Modifier.height(20.dp).width(20.dp),
                    color = Color.White,
                    strokeWidth = 2.dp,
                )
            } else {
                Text("Continue with Google", fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
fun BusinessSetupScreen(
    defaultEmail: String,
    defaultOwnerName: String,
    loading: Boolean,
    error: String?,
    onSave: (BusinessProfile) -> Unit,
    onSignOut: () -> Unit,
) {
    var businessName by remember { mutableStateOf("") }
    var ownerName by remember { mutableStateOf(defaultOwnerName) }
    var email by remember { mutableStateOf(defaultEmail) }
    var currency by remember { mutableStateOf("USD") }
    var prefix by remember { mutableStateOf("INV") }
    var taxLabel by remember { mutableStateOf("TAX") }
    var taxRate by remember { mutableStateOf("0") }
    var currencyMenu by remember { mutableStateOf(false) }
    val currencies = listOf("USD", "EUR", "GBP", "INR", "CAD", "AUD", "JPY", "SGD", "AED")

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.White)
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Set up your business", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
        Text(
            "Configure your invoice header, default currency, and numbering sequence.",
            style = MaterialTheme.typography.bodySmall,
            color = Color(0xFF64748B),
        )
        if (!error.isNullOrBlank()) {
            Text(error, color = Color(0xFFB91C1C), style = MaterialTheme.typography.bodySmall)
        }
        OutlinedTextField(
            value = businessName,
            onValueChange = { businessName = it },
            label = { Text("Business name *") },
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = ownerName,
            onValueChange = { ownerName = it },
            label = { Text("Owner / contact name") },
            modifier = Modifier.fillMaxWidth(),
        )
        OutlinedTextField(
            value = email,
            onValueChange = { email = it },
            label = { Text("Business email *") },
            modifier = Modifier.fillMaxWidth(),
        )
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(modifier = Modifier.weight(1f)) {
                OutlinedButton(
                    onClick = { currencyMenu = true },
                    modifier = Modifier.fillMaxWidth().height(54.dp),
                ) {
                    Text("Currency: $currency")
                }
                DropdownMenu(expanded = currencyMenu, onDismissRequest = { currencyMenu = false }) {
                    currencies.forEach { code ->
                        DropdownMenuItem(
                            text = { Text(code) },
                            onClick = {
                                currency = code
                                currencyMenu = false
                            },
                        )
                    }
                }
            }
            OutlinedTextField(
                value = prefix,
                onValueChange = { prefix = it.uppercase().take(16) },
                label = { Text("Prefix") },
                modifier = Modifier.weight(1f),
            )
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(
                value = taxLabel,
                onValueChange = { taxLabel = it.take(24) },
                label = { Text("Tax label") },
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(
                value = taxRate,
                onValueChange = { taxRate = it },
                label = { Text("Tax rate %") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
            )
        }
        Spacer(modifier = Modifier.height(6.dp))
        Button(
            onClick = {
                onSave(
                    BusinessProfile(
                        businessName = businessName.trim(),
                        ownerName = ownerName.trim(),
                        email = email.trim(),
                        currency = currency,
                        invoicePrefix = prefix.ifBlank { "INV" },
                        defaultTaxLabel = taxLabel.ifBlank { "TAX" },
                        defaultTaxRate = taxRate.toDoubleOrNull()?.coerceIn(0.0, 100.0) ?: 0.0,
                        pdfTemplate = "modern",
                    ),
                )
            },
            enabled = !loading && businessName.isNotBlank() && email.isNotBlank(),
            modifier = Modifier.fillMaxWidth().height(48.dp),
            colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
        ) {
            Text(if (loading) "Saving..." else "Launch workspace")
        }
        TextButton(onClick = onSignOut, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Sign out", color = Color(0xFF64748B))
        }
    }
}

@Composable
fun DashboardScreen(
    profile: BusinessProfile,
    invoices: List<Invoice>,
    customersCount: Int,
    productsCount: Int,
    entitlement: SubscriptionEntitlement,
    onCreateInvoice: () -> Unit,
    onOpenPlans: () -> Unit,
    onOpenProducts: () -> Unit,
    onOpenSettings: () -> Unit,
    onSharePdf: (Invoice) -> Unit,
) {
    val activeInvoices = invoices.filter { it.status != "cancelled" && it.status != "draft" }
    val paidTotal = activeInvoices.sumOf { if (it.status == "paid") it.total else it.amountPaid }
    val pendingTotal = activeInvoices.sumOf {
        if (it.status == "paid") 0.0 else (it.total - it.amountPaid).coerceAtLeast(0.0)
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = NovaNavy),
                shape = RoundedCornerShape(12.dp),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = if (entitlement.isPremium) "PREMIUM EDITION" else "FREE EDITION",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = NovaSky,
                    )
                    Text(
                        text = profile.businessName,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                    )
                    Text(
                        text = "Status: ${SubscriptionManager.stateLabel(entitlement)} · $customersCount clients · $productsCount items",
                        fontSize = 12.sp,
                        color = Color(0xFFCBD5E1),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                        Button(
                            onClick = onCreateInvoice,
                            colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
                        ) {
                            Icon(Icons.Default.Add, contentDescription = null)
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("New invoice")
                        }
                        OutlinedButton(
                            onClick = onOpenPlans,
                            border = BorderStroke(1.dp, NovaSky),
                        ) {
                            Text(if (entitlement.isPremium) "Manage plan" else "Upgrade", color = Color.White)
                        }
                    }
                }
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                KpiCard(
                    label = "Collected",
                    value = "${profile.currency} ${"%.2f".format(InvoiceCalculator.roundCurrency(paidTotal))}",
                    accent = NovaBlue,
                    modifier = Modifier.weight(1f),
                )
                KpiCard(
                    label = "Outstanding",
                    value = "${profile.currency} ${"%.2f".format(InvoiceCalculator.roundCurrency(pendingTotal))}",
                    accent = NovaNavy,
                    modifier = Modifier.weight(1f),
                )
            }
        }

        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onOpenProducts, modifier = Modifier.weight(1f)) {
                    Text("Products ($productsCount)")
                }
                OutlinedButton(onClick = onOpenSettings, modifier = Modifier.weight(1f)) {
                    Text("Settings & backup")
                }
            }
        }

        item {
            Text(
                text = "Recent invoices",
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp,
                color = NovaNavy,
                modifier = Modifier.padding(top = 4.dp),
            )
        }

        if (invoices.isEmpty()) {
            item {
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    colors = CardDefaults.cardColors(containerColor = NovaSurface),
                    border = BorderStroke(1.dp, NovaBorder),
                ) {
                    Text(
                        text = "No invoices yet. Tap New invoice to create your first bill.",
                        modifier = Modifier.padding(16.dp),
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFF64748B),
                    )
                }
            }
        } else {
            items(invoices.take(6), key = { it.id }) { inv ->
                InvoiceRowCard(inv = inv, onShare = { onSharePdf(inv) })
            }
        }
    }
}

@Composable
private fun KpiCard(label: String, value: String, accent: Color, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, NovaBorder),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Text(label, fontSize = 12.sp, color = Color(0xFF64748B))
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = value,
                fontSize = 16.sp,
                fontWeight = FontWeight.Bold,
                fontFamily = FontFamily.Monospace,
                color = accent,
            )
        }
    }
}

@Composable
private fun InvoiceRowCard(
    inv: Invoice,
    onMarkPaid: (() -> Unit)? = null,
    onDeleteDraft: (() -> Unit)? = null,
    onShare: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = BorderStroke(1.dp, NovaBorder),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(inv.invoiceNumber, fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, color = NovaNavy)
                    Text(inv.customerName, style = MaterialTheme.typography.bodyMedium, color = Color(0xFF334155))
                    Text("${inv.issueDate} · ${inv.status.uppercase()} · ${inv.template}", fontSize = 11.sp, color = Color(0xFF64748B))
                }
                Text(
                    text = "${inv.currency} ${"%.2f".format(inv.total)}",
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace,
                    color = NovaBlue,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = onShare) {
                    Icon(Icons.Default.Share, contentDescription = null)
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("PDF")
                }
                if (onMarkPaid != null && inv.status != "paid" && inv.status != "cancelled") {
                    TextButton(onClick = onMarkPaid) {
                        Icon(Icons.Default.Check, contentDescription = null)
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Mark paid")
                    }
                }
                if (onDeleteDraft != null && inv.status == "draft") {
                    TextButton(onClick = onDeleteDraft) {
                        Icon(Icons.Default.Delete, contentDescription = null, tint = Color(0xFFB91C1C))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Delete", color = Color(0xFFB91C1C))
                    }
                }
            }
        }
    }
}

@Composable
fun InvoicesScreen(
    invoices: List<Invoice>,
    onNewInvoice: () -> Unit,
    onMarkPaid: (Invoice) -> Unit,
    onDeleteDraft: (Invoice) -> Unit,
    onSharePdf: (Invoice) -> Unit,
) {
    var search by remember { mutableStateOf("") }
    val filtered = invoices.filter {
        search.isBlank() ||
            it.invoiceNumber.contains(search, ignoreCase = true) ||
            it.customerName.contains(search, ignoreCase = true)
    }
    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("Invoices", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
            Button(onClick = onNewInvoice, colors = ButtonDefaults.buttonColors(containerColor = NovaBlue)) {
                Icon(Icons.Default.Add, contentDescription = null)
                Spacer(modifier = Modifier.width(4.dp))
                Text("New")
            }
        }
        OutlinedTextField(
            value = search,
            onValueChange = { search = it },
            label = { Text("Search invoice number or customer") },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
        )
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.weight(1f)) {
            items(filtered, key = { it.id }) { inv ->
                InvoiceRowCard(
                    inv = inv,
                    onMarkPaid = { onMarkPaid(inv) },
                    onDeleteDraft = { onDeleteDraft(inv) },
                    onShare = { onSharePdf(inv) },
                )
            }
        }
    }
}

private data class DraftLine(
    val id: String,
    val name: String,
    val qty: String,
    val price: String,
    val unit: String = "unit",
    val productId: String = "",
)

@Composable
fun InvoiceMakerScreen(
    profile: BusinessProfile,
    customers: List<Customer>,
    products: List<Product>,
    entitlement: SubscriptionEntitlement,
    onOpenPlans: () -> Unit,
    onCancel: () -> Unit,
    onSave: (Invoice, List<InvoiceItem>, Long) -> Unit,
) {
    val invNumber = remember(profile.nextInvoiceNumber) {
        InvoiceCalculator.formatInvoiceNumber(profile.invoicePrefix, profile.nextInvoiceNumber)
    }
    var selectedCustomer by remember { mutableStateOf<Customer?>(customers.firstOrNull()) }
    var customName by remember { mutableStateOf("") }
    var customerMenu by remember { mutableStateOf(false) }
    var productMenu by remember { mutableStateOf(false) }
    var templateMenu by remember { mutableStateOf(false) }

    val initialTemplate = if (!InvoiceTemplates.isPremium(profile.pdfTemplate) || entitlement.isPremium) {
        profile.pdfTemplate
    } else {
        "modern"
    }
    var selectedTemplate by remember { mutableStateOf(initialTemplate) }
    var discountType by remember { mutableStateOf("percent") }
    var discountValue by remember { mutableStateOf("0") }
    var taxRate by remember { mutableStateOf(profile.defaultTaxRate.toString()) }
    var notes by remember { mutableStateOf(profile.defaultNotes) }
    var validationError by remember { mutableStateOf<String?>(null) }

    val today = remember { LocalDate.now().toString() }
    val defaultDue = remember { LocalDate.now().plusDays(14).toString() }
    var dueDate by remember { mutableStateOf(defaultDue) }

    val lines = remember {
        mutableStateListOf(DraftLine("item_${System.currentTimeMillis()}", "", "1", "0"))
    }

    val previewItems = lines.mapIndexed { idx, line ->
        InvoiceItem(
            id = line.id,
            name = line.name.ifBlank { "Item #${idx + 1}" },
            quantity = line.qty.toDoubleOrNull() ?: 0.0,
            unitPrice = line.price.toDoubleOrNull() ?: 0.0,
            unit = line.unit,
            productId = line.productId,
            sortOrder = idx,
        )
    }
    val totals = InvoiceCalculator.calculate(
        items = previewItems,
        discountType = discountType,
        discountValue = discountValue.toDoubleOrNull() ?: 0.0,
        taxRate = taxRate.toDoubleOrNull() ?: 0.0,
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("New $invNumber", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
            TextButton(onClick = onCancel) { Text("Cancel") }
        }

        if (!validationError.isNullOrBlank()) {
            Text(validationError!!, color = Color(0xFFB91C1C), style = MaterialTheme.typography.bodySmall)
        }

        // Customer selection
        if (customers.isNotEmpty()) {
            Box(modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(onClick = { customerMenu = true }, modifier = Modifier.fillMaxWidth()) {
                    Text(selectedCustomer?.let { "Customer: ${it.name}" } ?: "Select customer or use custom")
                }
                DropdownMenu(expanded = customerMenu, onDismissRequest = { customerMenu = false }) {
                    DropdownMenuItem(text = { Text("Custom / Walk-in") }, onClick = { selectedCustomer = null; customerMenu = false })
                    customers.forEach { c ->
                        DropdownMenuItem(text = { Text(c.name) }, onClick = { selectedCustomer = c; customerMenu = false })
                    }
                }
            }
        }
        if (selectedCustomer == null) {
            OutlinedTextField(
                value = customName,
                onValueChange = { customName = it },
                label = { Text("Customer name *") },
                modifier = Modifier.fillMaxWidth(),
            )
        }

        // Template selector (Free & Premium grouped)
        Box(modifier = Modifier.fillMaxWidth()) {
            val meta = InvoiceTemplates.CATALOG.firstOrNull { it.id == selectedTemplate }
            OutlinedButton(onClick = { templateMenu = true }, modifier = Modifier.fillMaxWidth()) {
                Text("PDF Template: ${meta?.label ?: selectedTemplate}")
            }
            DropdownMenu(expanded = templateMenu, onDismissRequest = { templateMenu = false }) {
                InvoiceTemplates.CATALOG.forEach { t ->
                    val locked = t.edition.wireName == "premium" && !entitlement.isPremium
                    DropdownMenuItem(
                        text = {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                if (locked) Icon(Icons.Default.Lock, contentDescription = null, tint = Color(0xFF64748B))
                                Text("${t.label} (${if (locked) "Premium" else t.edition.wireName.uppercase()})")
                            }
                        },
                        onClick = {
                            templateMenu = false
                            if (locked) {
                                onOpenPlans()
                            } else {
                                selectedTemplate = t.id
                            }
                        },
                    )
                }
            }
        }

        OutlinedTextField(
            value = dueDate,
            onValueChange = { dueDate = it },
            label = { Text("Due date (YYYY-MM-DD)") },
            modifier = Modifier.fillMaxWidth(),
        )

        // Line items
        HorizontalDivider(color = NovaBorder)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("Line items", fontWeight = FontWeight.Bold, color = NovaNavy)
            if (products.isNotEmpty()) {
                Box {
                    TextButton(onClick = { productMenu = true }) { Text("+ Catalog") }
                    DropdownMenu(expanded = productMenu, onDismissRequest = { productMenu = false }) {
                        products.forEach { p ->
                            DropdownMenuItem(
                                text = { Text("${p.name} (${profile.currency} ${"%.2f".format(p.unitPrice)})") },
                                onClick = {
                                    productMenu = false
                                    lines.add(DraftLine("item_${System.currentTimeMillis()}_${lines.size}", p.name, "1", p.unitPrice.toString(), p.unit, p.id))
                                },
                            )
                        }
                    }
                }
            }
        }

        lines.forEachIndexed { idx, line ->
            Card(
                colors = CardDefaults.cardColors(containerColor = NovaSurface),
                border = BorderStroke(1.dp, NovaBorder),
            ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = line.name,
                            onValueChange = { lines[idx] = line.copy(name = it) },
                            label = { Text("Item name") },
                            modifier = Modifier.weight(1f),
                        )
                        if (lines.size > 1) {
                            IconButton(onClick = { lines.removeAt(idx) }) {
                                Icon(Icons.Default.Delete, contentDescription = "Remove line")
                            }
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = line.qty,
                            onValueChange = { lines[idx] = line.copy(qty = it) },
                            label = { Text("Qty") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = line.price,
                            onValueChange = { lines[idx] = line.copy(price = it) },
                            label = { Text("Unit price") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
        OutlinedButton(onClick = { lines.add(DraftLine("item_${System.currentTimeMillis()}_${lines.size}", "", "1", "0")) }) {
            Text("+ Add line item")
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = discountValue,
                onValueChange = { discountValue = it },
                label = { Text(if (discountType == "percent") "Discount %" else "Discount ${profile.currency}") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
            )
            OutlinedTextField(
                value = taxRate,
                onValueChange = { taxRate = it },
                label = { Text("${profile.defaultTaxLabel} %") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.weight(1f),
            )
        }
        TextButton(onClick = { discountType = if (discountType == "percent") "fixed" else "percent" }) {
            Text("Switch discount mode (currently: $discountType)")
        }
        OutlinedTextField(
            value = notes,
            onValueChange = { notes = it },
            label = { Text("Notes") },
            modifier = Modifier.fillMaxWidth(),
        )

        Surface(color = NovaSurface, shape = RoundedCornerShape(10.dp), border = BorderStroke(1.dp, NovaBorder), modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Subtotal: ${profile.currency} ${"%.2f".format(totals.subtotal)}", fontFamily = FontFamily.Monospace)
                Text("Discount: -${profile.currency} ${"%.2f".format(totals.discountAmount)}", fontFamily = FontFamily.Monospace)
                Text("Tax: ${profile.currency} ${"%.2f".format(totals.taxAmount)}", fontFamily = FontFamily.Monospace)
                Text("Total: ${profile.currency} ${"%.2f".format(totals.total)}", fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace, color = NovaBlue, fontSize = 18.sp)
            }
        }

        fun submitWithStatus(status: String) {
            val custName = selectedCustomer?.name ?: customName.trim()
            if (custName.isBlank()) {
                validationError = "Please select or enter a customer name."
                return
            }
            if (lines.any { it.name.isBlank() }) {
                validationError = "Enter a name for every line item."
                return
            }
            val finalItems = lines.mapIndexed { idx, l ->
                InvoiceItem(
                    id = l.id,
                    productId = l.productId,
                    name = l.name.trim(),
                    quantity = l.qty.toDoubleOrNull() ?: Double.NaN,
                    unitPrice = l.price.toDoubleOrNull() ?: Double.NaN,
                    unit = l.unit,
                    sortOrder = idx,
                )
            }
            try {
                InvoiceCalculator.validateLineItems(finalItems)
            } catch (e: Exception) {
                validationError = e.message
                return
            }
            validationError = null
            val invoice = Invoice(
                id = "inv_${System.currentTimeMillis()}",
                invoiceNumber = invNumber,
                customerId = selectedCustomer?.id ?: "walk_in",
                customerName = custName,
                customerCompany = selectedCustomer?.company.orEmpty(),
                customerEmail = selectedCustomer?.email.orEmpty(),
                customerPhone = selectedCustomer?.phone.orEmpty(),
                customerAddress = selectedCustomer?.address.orEmpty(),
                customerTaxId = selectedCustomer?.taxId.orEmpty(),
                issueDate = today,
                dueDate = if (dueDate >= today) dueDate else today,
                status = status,
                currency = profile.currency,
                discountType = discountType,
                discountValue = discountValue.toDoubleOrNull() ?: 0.0,
                taxLabel = profile.defaultTaxLabel,
                taxRate = taxRate.toDoubleOrNull() ?: 0.0,
                amountPaid = if (status == "paid") totals.total else 0.0,
                notes = notes.trim(),
                paymentTerms = profile.defaultPaymentTerms,
                template = selectedTemplate,
            )
            onSave(invoice, finalItems, profile.nextInvoiceNumber + 1L)
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton(onClick = { submitWithStatus("draft") }, modifier = Modifier.weight(1f)) {
                Text("Save draft")
            }
            Button(
                onClick = { submitWithStatus("sent") },
                colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
                modifier = Modifier.weight(1f),
            ) {
                Text("Save & issue")
            }
        }
    }
}
