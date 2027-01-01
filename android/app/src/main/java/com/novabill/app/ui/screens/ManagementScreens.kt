package com.novabill.app.ui.screens

import android.app.Activity
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.novabill.app.billing.BillingUiMessage
import com.novabill.app.billing.SubscriptionManager
import com.novabill.app.data.model.BillingTransaction
import com.novabill.app.data.model.BusinessProfile
import com.novabill.app.data.model.CloudBackupRecord
import com.novabill.app.data.model.Customer
import com.novabill.app.data.model.Invoice
import com.novabill.app.data.model.InvoiceTemplates
import com.novabill.app.data.model.Product
import com.novabill.app.data.model.ServerAnalyticsResult
import com.novabill.app.data.model.SubscriptionEntitlement
import com.novabill.app.data.model.SupportTicket
import com.novabill.app.domain.InvoiceCalculator
import com.novabill.app.ui.theme.NovaBlue
import com.novabill.app.ui.theme.NovaBorder
import com.novabill.app.ui.theme.NovaNavy
import com.novabill.app.ui.theme.NovaSky
import com.novabill.app.ui.theme.NovaSurface

@Composable
fun CustomersScreen(
    customers: List<Customer>,
    onSave: (Customer, Boolean) -> Unit,
    onDelete: (String) -> Unit,
) {
    var editing by remember { mutableStateOf<Customer?>(null) }
    var showForm by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var company by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }

    fun openForm(customer: Customer?) {
        editing = customer
        name = customer?.name.orEmpty()
        company = customer?.company.orEmpty()
        email = customer?.email.orEmpty()
        phone = customer?.phone.orEmpty()
        showForm = true
    }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("Customers", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
            Button(onClick = { openForm(null) }, colors = ButtonDefaults.buttonColors(containerColor = NovaBlue)) {
                Icon(Icons.Default.Add, contentDescription = null)
                Spacer(modifier = Modifier.width(4.dp))
                Text("Add")
            }
        }
        if (showForm) {
            Card(colors = CardDefaults.cardColors(containerColor = NovaSurface), border = BorderStroke(1.dp, NovaBorder)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(if (editing == null) "New customer" else "Edit customer", fontWeight = FontWeight.Bold, color = NovaNavy)
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Name *") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = company, onValueChange = { company = it }, label = { Text("Company") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = phone, onValueChange = { phone = it }, label = { Text("Phone") }, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { showForm = false }, modifier = Modifier.weight(1f)) { Text("Cancel") }
                        Button(
                            onClick = {
                                val target = (editing ?: Customer()).copy(name = name, company = company, email = email, phone = phone)
                                onSave(target, editing != null)
                                showForm = false
                            },
                            enabled = name.isNotBlank(),
                            colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
                            modifier = Modifier.weight(1f),
                        ) { Text("Save") }
                    }
                }
            }
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.weight(1f)) {
            items(customers, key = { it.id }) { c ->
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
                    Row(modifier = Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(c.name, fontWeight = FontWeight.Bold, color = NovaNavy)
                            if (c.company.isNotBlank()) Text(c.company, style = MaterialTheme.typography.bodySmall, color = Color(0xFF475569))
                            if (c.email.isNotBlank()) Text(c.email, style = MaterialTheme.typography.bodySmall, color = Color(0xFF64748B))
                        }
                        TextButton(onClick = { openForm(c) }) { Text("Edit") }
                        IconButton(onClick = { onDelete(c.id) }) {
                            Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color(0xFFB91C1C))
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ProductsScreen(
    products: List<Product>,
    currency: String,
    onSave: (Product, Boolean) -> Unit,
    onDelete: (String) -> Unit,
) {
    var editing by remember { mutableStateOf<Product?>(null) }
    var showForm by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var price by remember { mutableStateOf("0") }
    var unit by remember { mutableStateOf("unit") }

    fun openForm(product: Product?) {
        editing = product
        name = product?.name.orEmpty()
        price = product?.unitPrice?.toString() ?: "0"
        unit = product?.unit ?: "unit"
        showForm = true
    }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("Products & services", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
            Button(onClick = { openForm(null) }, colors = ButtonDefaults.buttonColors(containerColor = NovaBlue)) {
                Icon(Icons.Default.Add, contentDescription = null)
                Spacer(modifier = Modifier.width(4.dp))
                Text("Add")
            }
        }
        if (showForm) {
            Card(colors = CardDefaults.cardColors(containerColor = NovaSurface), border = BorderStroke(1.dp, NovaBorder)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Item name *") }, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = price,
                            onValueChange = { price = it },
                            label = { Text("Price ($currency)") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(value = unit, onValueChange = { unit = it }, label = { Text("Unit") }, modifier = Modifier.weight(1f))
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { showForm = false }, modifier = Modifier.weight(1f)) { Text("Cancel") }
                        Button(
                            onClick = {
                                val target = (editing ?: Product()).copy(
                                    name = name,
                                    unitPrice = price.toDoubleOrNull()?.coerceAtLeast(0.0) ?: 0.0,
                                    unit = unit.ifBlank { "unit" },
                                )
                                onSave(target, editing != null)
                                showForm = false
                            },
                            enabled = name.isNotBlank(),
                            colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
                            modifier = Modifier.weight(1f),
                        ) { Text("Save") }
                    }
                }
            }
        }
        LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.weight(1f)) {
            items(products, key = { it.id }) { p ->
                Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
                    Row(modifier = Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(p.name, fontWeight = FontWeight.Bold, color = NovaNavy)
                            Text("$currency ${"%.2f".format(p.unitPrice)} / ${p.unit}", fontFamily = FontFamily.Monospace, color = NovaBlue, fontSize = 13.sp)
                        }
                        TextButton(onClick = { openForm(p) }) { Text("Edit") }
                        IconButton(onClick = { onDelete(p.id) }) {
                            Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color(0xFFB91C1C))
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ReportsScreen(
    invoices: List<Invoice>,
    currency: String,
    entitlement: SubscriptionEntitlement,
    analytics: ServerAnalyticsResult?,
    analyticsError: String?,
    onLoadAnalytics: (String) -> Unit,
    onOpenPlans: () -> Unit,
) {
    val active = invoices.filter { it.status != "cancelled" && it.status != "draft" }
    val billed = InvoiceCalculator.roundCurrency(active.sumOf { it.total })
    val collected = InvoiceCalculator.roundCurrency(active.sumOf { if (it.status == "paid") it.total else it.amountPaid })
    val pending = InvoiceCalculator.roundCurrency((billed - collected).coerceAtLeast(0.0))
    val taxTotal = InvoiceCalculator.roundCurrency(active.sumOf { it.taxAmount })
    val year = java.time.LocalDate.now().year.toString()

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Reports", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
        Text("Basic report summary ($year) — included in Free Edition", style = MaterialTheme.typography.bodySmall, color = Color(0xFF64748B))

        Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                ReportRow("Gross billed", "$currency ${"%.2f".format(billed)}")
                ReportRow("Collected", "$currency ${"%.2f".format(collected)}")
                ReportRow("Outstanding", "$currency ${"%.2f".format(pending)}")
                ReportRow("Tax billed", "$currency ${"%.2f".format(taxTotal)}")
            }
        }

        HorizontalDivider(color = NovaBorder)
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("Advanced analytics", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
            if (entitlement.isPremium) {
                IconButton(onClick = { onLoadAnalytics(year) }) {
                    Icon(Icons.Default.Refresh, contentDescription = "Refresh analytics")
                }
            }
        }

        if (!entitlement.isPremium) {
            Card(colors = CardDefaults.cardColors(containerColor = NovaSurface), border = BorderStroke(1.dp, NovaBorder)) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Default.Lock, contentDescription = null, tint = NovaBlue)
                        Text("Protected Premium feature", fontWeight = FontWeight.Bold, color = NovaNavy)
                    }
                    Text(
                        "Aging buckets, collection rate, tax liability, and top customer concentration are computed on the server for active Premium accounts.",
                        style = MaterialTheme.typography.bodySmall,
                        color = Color(0xFF475569),
                    )
                    Button(onClick = onOpenPlans, colors = ButtonDefaults.buttonColors(containerColor = NovaBlue)) {
                        Text("View plans")
                    }
                }
            }
        } else if (!analyticsError.isNullOrBlank()) {
            Text(analyticsError, color = Color(0xFFB91C1C), style = MaterialTheme.typography.bodySmall)
        } else if (analytics != null) {
            Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    ReportRow("Collection rate", "${analytics.collectionRate}%")
                    ReportRow("Avg invoice value", "$currency ${"%.2f".format(analytics.averageInvoiceValue)}")
                    ReportRow("Total discounts", "$currency ${"%.2f".format(analytics.totalDiscounted)}")
                    ReportRow("Aging 1–30 days", "${analytics.aging1to30.count} · $currency ${"%.2f".format(analytics.aging1to30.amount)}")
                    ReportRow("Aging 31–60 days", "${analytics.aging31to60.count} · $currency ${"%.2f".format(analytics.aging31to60.amount)}")
                    ReportRow("Aging 61–90 days", "${analytics.aging61to90.count} · $currency ${"%.2f".format(analytics.aging61to90.amount)}")
                    ReportRow("Aging 90+ days", "${analytics.aging90plus.count} · $currency ${"%.2f".format(analytics.aging90plus.amount)}")
                }
            }
        } else {
            OutlinedButton(onClick = { onLoadAnalytics(year) }) { Text("Load server analytics") }
        }
    }
}

@Composable
private fun ReportRow(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = Color(0xFF475569))
        Text(value, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold, color = NovaNavy, fontSize = 13.sp)
    }
}

@Composable
fun PlansScreen(
    entitlement: SubscriptionEntitlement,
    refreshing: Boolean,
    billingMessage: BillingUiMessage,
    cloudBackups: List<CloudBackupRecord>,
    supportTickets: List<SupportTicket>,
    onRefreshEntitlement: () -> Unit,
    onLaunchPlayPurchase: (Activity, String) -> Unit,
    onRestorePurchases: () -> Unit,
    onCreateCloudBackup: (String) -> Unit,
    onDeleteCloudBackup: (String) -> Unit,
    onSubmitTicket: (String, String, String) -> Unit,
    billingTransactions: List<BillingTransaction> = emptyList(),
) {
    val activity = LocalContext.current as? Activity
    var backupLabel by remember { mutableStateOf("") }
    var ticketSubject by remember { mutableStateOf("") }
    var ticketMessage by remember { mutableStateOf("") }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text("Plans & editions", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
            IconButton(onClick = onRefreshEntitlement, enabled = !refreshing) {
                Icon(Icons.Default.Refresh, contentDescription = "Verify status")
            }
        }

        // Current edition card
        Card(colors = CardDefaults.cardColors(containerColor = NovaNavy), shape = RoundedCornerShape(12.dp)) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    if (entitlement.isPremium) "PREMIUM EDITION" else "FREE EDITION",
                    color = NovaSky,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    "Status: ${SubscriptionManager.stateLabel(entitlement)}",
                    color = Color.White,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    "Your invoices and past cloud backups remain safe even if Premium expires or is cancelled. No payments are simulated.",
                    color = Color(0xFFCBD5E1),
                    fontSize = 12.sp,
                )
                if (!entitlement.isPremium) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                        Button(
                            onClick = { activity?.let { onLaunchPlayPurchase(it, SubscriptionManager.PRODUCT_MONTHLY) } },
                            colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
                            modifier = Modifier.weight(1f),
                        ) { Text(SubscriptionManager.PRICE_MONTHLY_INR, fontSize = 12.sp) }
                        OutlinedButton(
                            onClick = { activity?.let { onLaunchPlayPurchase(it, SubscriptionManager.PRODUCT_YEARLY) } },
                            border = BorderStroke(1.dp, NovaSky),
                            modifier = Modifier.weight(1f),
                        ) { Text(SubscriptionManager.PRICE_YEARLY_INR, color = Color.White, fontSize = 12.sp) }
                    }
                    Text(
                        "Android uses Google Play Billing. Save ₹2,089/year with Annual. India web checkout uses Razorpay (${if (entitlement.razorpayConfigured) entitlement.paymentMode else "test mode ready on server"}).",
                        color = Color(0xFF93C5FD),
                        fontSize = 11.sp,
                    )
                }
                TextButton(onClick = onRestorePurchases) {
                    Text("Restore Google Play purchases", color = NovaSky)
                }
                when (billingMessage) {
                    is BillingUiMessage.Info -> Text(billingMessage.text, color = Color(0xFFDBEAFE), fontSize = 12.sp)
                    is BillingUiMessage.Error -> Text(billingMessage.text, color = Color(0xFFFCA5A5), fontSize = 12.sp)
                    BillingUiMessage.Idle -> {}
                }
            }
        }

        // Comparison summary
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Free vs. Premium", fontWeight = FontWeight.Bold, color = NovaNavy)
                listOf(
                    Triple("Invoices, clients & products", true, true),
                    Triple("3 Free PDF templates", true, true),
                    Triple("Local JSON backup & restore", true, true),
                    Triple("3 Premium PDF templates", false, true),
                    Triple("Server aging & tax analytics", false, true),
                    Triple("Cloud backup & multi-device sync", false, true),
                    Triple("Priority support queue", false, true),
                ).forEach { (label, free, prem) ->
                    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(label, modifier = Modifier.weight(1f), fontSize = 12.sp, color = NovaNavy)
                        Icon(if (free) Icons.Default.Check else Icons.Default.Close, contentDescription = null, tint = if (free) NovaBlue else Color(0xFFCBD5E1))
                        Spacer(modifier = Modifier.width(16.dp))
                        Icon(if (prem) Icons.Default.Check else Icons.Default.Close, contentDescription = null, tint = NovaBlue)
                    }
                }
            }
        }

        // Billing & transaction history
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Billing & transaction history", fontWeight = FontWeight.Bold, color = NovaNavy)
                Text(
                    "Edition: ${if (entitlement.isPremium) "Premium" else "Free"} · Status: ${SubscriptionManager.stateLabel(entitlement)} · Provider: ${if (entitlement.provider == "none") "None" else entitlement.provider}",
                    fontSize = 11.sp,
                    color = Color(0xFF475569),
                )
                if (billingTransactions.isEmpty()) {
                    Text(
                        "No verified billing transactions yet. Completed Google Play, Razorpay, or Stripe payments appear here after server verification.",
                        fontSize = 12.sp,
                        color = Color(0xFF64748B),
                    )
                } else {
                    billingTransactions.forEach { tx ->
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("Premium ${tx.cycle} (${tx.provider})", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = NovaNavy)
                                Text(tx.referenceId, fontSize = 10.sp, fontFamily = FontFamily.Monospace, color = Color(0xFF64748B))
                            }
                            Text(
                                "₹${"%.0f".format(tx.amountInr)} · ${tx.status}",
                                fontSize = 12.sp,
                                fontFamily = FontFamily.Monospace,
                                color = NovaBlue,
                            )
                        }
                    }
                }
            }
        }

        // Cloud backup
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Cloud backup & sync", fontWeight = FontWeight.Bold, color = NovaNavy)
                OutlinedTextField(
                    value = backupLabel,
                    onValueChange = { backupLabel = it },
                    label = { Text("Snapshot label") },
                    enabled = entitlement.isPremium,
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = {
                        onCreateCloudBackup(backupLabel.ifBlank { "Android snapshot" })
                        backupLabel = ""
                    },
                    enabled = entitlement.isPremium,
                    colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
                ) { Text(if (entitlement.isPremium) "Save cloud snapshot" else "Premium required") }
                cloudBackups.forEach { b ->
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(b.label, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                            Text("${b.invoicesCount} invoices · SHA-256: ${b.checksumSha256.take(12)}…", fontSize = 11.sp, color = Color(0xFF64748B), fontFamily = FontFamily.Monospace)
                        }
                        IconButton(onClick = { onDeleteCloudBackup(b.id) }) {
                            Icon(Icons.Default.Delete, contentDescription = "Delete snapshot", tint = Color(0xFFB91C1C))
                        }
                    }
                }
            }
        }

        // Priority Support
        Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Priority support", fontWeight = FontWeight.Bold, color = NovaNavy)
                OutlinedTextField(
                    value = ticketSubject,
                    onValueChange = { ticketSubject = it },
                    label = { Text("Subject") },
                    enabled = entitlement.isPremium,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = ticketMessage,
                    onValueChange = { ticketMessage = it },
                    label = { Text("Message") },
                    enabled = entitlement.isPremium,
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = {
                        if (ticketSubject.isNotBlank() && ticketMessage.isNotBlank()) {
                            onSubmitTicket(ticketSubject, "general", ticketMessage)
                            ticketSubject = ""
                            ticketMessage = ""
                        }
                    },
                    enabled = entitlement.isPremium && ticketSubject.isNotBlank() && ticketMessage.isNotBlank(),
                    colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
                ) { Text(if (entitlement.isPremium) "Submit priority ticket" else "Premium required") }
                supportTickets.forEach { t ->
                    Text("${t.subject} (${t.priority} · ${t.status})", fontSize = 12.sp, color = Color(0xFF334155))
                }
            }
        }
    }
}

@Composable
fun SettingsScreen(
    profile: BusinessProfile,
    entitlement: SubscriptionEntitlement,
    exportedBackupJson: String?,
    onSaveProfile: (BusinessProfile) -> Unit,
    onExportLocalBackup: () -> Unit,
    onRestoreLocalBackup: (String) -> Unit,
    onOpenPlans: () -> Unit,
    onSignOut: () -> Unit,
) {
    var businessName by remember(profile.businessName) { mutableStateOf(profile.businessName) }
    var email by remember(profile.email) { mutableStateOf(profile.email) }
    var prefix by remember(profile.invoicePrefix) { mutableStateOf(profile.invoicePrefix) }
    var defaultTemplate by remember(profile.pdfTemplate) { mutableStateOf(profile.pdfTemplate) }
    var templateMenu by remember { mutableStateOf(false) }
    var restoreText by remember { mutableStateOf("") }

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("Settings", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = NovaNavy)
        OutlinedTextField(value = businessName, onValueChange = { businessName = it }, label = { Text("Business name") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(value = prefix, onValueChange = { prefix = it.uppercase().take(16) }, label = { Text("Invoice prefix") }, modifier = Modifier.fillMaxWidth())

        Box(modifier = Modifier.fillMaxWidth()) {
            OutlinedButton(onClick = { templateMenu = true }, modifier = Modifier.fillMaxWidth()) {
                Text("Default template: $defaultTemplate")
            }
            DropdownMenu(expanded = templateMenu, onDismissRequest = { templateMenu = false }) {
                InvoiceTemplates.CATALOG.forEach { t ->
                    val locked = t.edition.wireName == "premium" && !entitlement.isPremium && profile.pdfTemplate != t.id
                    DropdownMenuItem(
                        text = { Text("${t.label}${if (locked) " (Premium)" else ""}") },
                        onClick = {
                            templateMenu = false
                            if (locked) onOpenPlans() else defaultTemplate = t.id
                        },
                    )
                }
            }
        }

        Button(
            onClick = {
                onSaveProfile(profile.copy(businessName = businessName, email = email, invoicePrefix = prefix, pdfTemplate = defaultTemplate))
            },
            colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
            modifier = Modifier.fillMaxWidth(),
        ) { Text("Save settings") }

        HorizontalDivider(color = NovaBorder)
        Card(colors = CardDefaults.cardColors(containerColor = NovaSurface), border = BorderStroke(1.dp, NovaBorder)) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Edition: ${if (entitlement.isPremium) "Premium" else "Free"} · ${SubscriptionManager.stateLabel(entitlement)}", fontWeight = FontWeight.Bold, color = NovaNavy)
                OutlinedButton(onClick = onOpenPlans, modifier = Modifier.fillMaxWidth()) { Text("Open plans & comparison") }
            }
        }

        Card(colors = CardDefaults.cardColors(containerColor = Color.White), border = BorderStroke(1.dp, NovaBorder)) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Local JSON backup & restore (Free)", fontWeight = FontWeight.Bold, color = NovaNavy)
                OutlinedButton(onClick = onExportLocalBackup, modifier = Modifier.fillMaxWidth()) { Text("Generate backup JSON") }
                if (!exportedBackupJson.isNullOrBlank()) {
                    Text("Backup ready (${exportedBackupJson.length} bytes).", fontSize = 11.sp, color = NovaBlue, fontFamily = FontFamily.Monospace)
                }
                OutlinedTextField(
                    value = restoreText,
                    onValueChange = { restoreText = it },
                    label = { Text("Paste backup JSON to restore") },
                    modifier = Modifier.fillMaxWidth(),
                    maxLines = 4,
                )
                Button(
                    onClick = { onRestoreLocalBackup(restoreText) },
                    enabled = restoreText.isNotBlank(),
                    colors = ButtonDefaults.buttonColors(containerColor = NovaBlue),
                ) { Text("Restore backup") }
            }
        }

        OutlinedButton(onClick = onSignOut, modifier = Modifier.fillMaxWidth()) {
            Text("Sign out", color = Color(0xFFB91C1C))
        }
    }
}
