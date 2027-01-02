package com.novabill.app.ui.viewmodel

import android.app.Activity
import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.novabill.app.R
import com.novabill.app.auth.GoogleSignInHelper
import com.novabill.app.billing.PremiumFeature
import com.novabill.app.billing.SubscriptionManager
import com.novabill.app.data.model.BusinessProfile
import com.novabill.app.data.model.CloudBackupRecord
import com.novabill.app.data.model.Customer
import com.novabill.app.data.model.Invoice
import com.novabill.app.data.model.InvoiceItem
import com.novabill.app.data.model.InvoiceTemplates
import com.novabill.app.data.model.Product
import com.novabill.app.data.model.ServerAnalyticsResult
import com.novabill.app.data.model.SubscriptionEntitlement
import com.novabill.app.data.model.SupportTicket
import com.novabill.app.data.repository.EntitlementApiClient
import com.novabill.app.data.repository.FirestoreInvoiceRepository
import com.novabill.app.pdf.InvoicePdfGenerator
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class NovaUiState(
    val user: FirebaseUser? = null,
    val profile: BusinessProfile? = null,
    val profileChecked: Boolean = false,
    val loading: Boolean = false,
    val signingIn: Boolean = false,
    val message: String? = null,
    val error: String? = null,
    val customers: List<Customer> = emptyList(),
    val products: List<Product> = emptyList(),
    val invoices: List<Invoice> = emptyList(),
    val entitlement: SubscriptionEntitlement = SubscriptionManager.defaultFree(""),
    val refreshingEntitlement: Boolean = false,
    val analytics: ServerAnalyticsResult? = null,
    val analyticsError: String? = null,
    val cloudBackups: List<CloudBackupRecord> = emptyList(),
    val supportTickets: List<SupportTicket> = emptyList(),
    val exportedBackupJson: String? = null,
)

class NovaViewModel(
    private val context: Context,
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
    private val repo: FirestoreInvoiceRepository = FirestoreInvoiceRepository(),
) : ViewModel() {

    val apiClient = EntitlementApiClient(
        baseUrl = context.getString(R.string.api_base_url),
        auth = auth,
    )

    private val _state = MutableStateFlow(NovaUiState(user = auth.currentUser))
    val state: StateFlow<NovaUiState> = _state.asStateFlow()

    private val authListener = FirebaseAuth.AuthStateListener { firebaseAuth ->
        val next = firebaseAuth.currentUser
        _state.update { it.copy(user = next) }
        if (next != null) {
            loadSession(next.uid)
        } else {
            _state.value = NovaUiState(profileChecked = true)
        }
    }

    init {
        auth.addAuthStateListener(authListener)
    }

    override fun onCleared() {
        auth.removeAuthStateListener(authListener)
        super.onCleared()
    }

    fun clearNotices() {
        _state.update { it.copy(message = null, error = null) }
    }

    fun signInWithGoogle(activity: Activity) {
        if (_state.value.signingIn) return
        viewModelScope.launch {
            _state.update { it.copy(signingIn = true, error = null) }
            val result = GoogleSignInHelper.signInWithGoogle(activity, auth)
            _state.update {
                it.copy(
                    signingIn = false,
                    error = result.exceptionOrNull()?.message,
                )
            }
        }
    }

    fun reportSignInError(message: String) {
        _state.update { it.copy(signingIn = false, error = message) }
    }

    fun signOut() {
        auth.signOut()
    }

    private fun loadSession(uid: String) {
        viewModelScope.launch {
            _state.update { it.copy(loading = true, profileChecked = false, error = null) }
            try {
                val profile = repo.getBusinessProfile(uid)
                val entitlement = apiClient.fetchEntitlement(uid)
                _state.update { it.copy(profile = profile, entitlement = entitlement, profileChecked = true) }
                if (profile != null) {
                    refreshWorkspaceData(uid)
                }
            } catch (err: Exception) {
                _state.update {
                    it.copy(
                        profileChecked = true,
                        error = err.message ?: "Unable to load business workspace.",
                    )
                }
            } finally {
                _state.update { it.copy(loading = false) }
            }
        }
    }

    fun refreshWorkspace() {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch { refreshWorkspaceData(uid) }
    }

    private suspend fun refreshWorkspaceData(uid: String) {
        try {
            val customers = repo.listCustomers(uid)
            val products = repo.listProducts(uid)
            val invoices = repo.listInvoices(uid)
            val backups = try { repo.listCloudBackups(uid) } catch (_: Exception) { emptyList() }
            val tickets = try { repo.listSupportTickets(uid) } catch (_: Exception) { emptyList() }
            _state.update {
                it.copy(
                    customers = customers,
                    products = products,
                    invoices = invoices,
                    cloudBackups = backups,
                    supportTickets = tickets,
                )
            }
        } catch (err: Exception) {
            _state.update { it.copy(error = err.message ?: "Sync failed.") }
        }
    }

    fun refreshEntitlement() {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            _state.update { it.copy(refreshingEntitlement = true) }
            val next = apiClient.fetchEntitlement(uid)
            _state.update { it.copy(entitlement = next, refreshingEntitlement = false) }
            if (next.isPremium) {
                loadAdvancedAnalytics(java.time.LocalDate.now().year.toString())
            }
        }
    }

    fun saveInitialProfile(profile: BusinessProfile) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            _state.update { it.copy(loading = true, error = null) }
            try {
                repo.createBusinessProfile(uid, profile)
                val saved = repo.getBusinessProfile(uid)
                _state.update { it.copy(profile = saved, message = "Business profile saved.") }
                refreshWorkspaceData(uid)
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not save profile.") }
            } finally {
                _state.update { it.copy(loading = false) }
            }
        }
    }

    fun updateProfile(profile: BusinessProfile) {
        val uid = _state.value.user?.uid ?: return
        val current = _state.value.profile
        val entitlement = _state.value.entitlement
        if (InvoiceTemplates.isPremium(profile.pdfTemplate) &&
            profile.pdfTemplate != current?.pdfTemplate &&
            !entitlement.isPremium
        ) {
            _state.update { it.copy(error = "Premium default templates require an active Premium subscription.") }
            return
        }
        viewModelScope.launch {
            try {
                repo.updateBusinessProfile(uid, profile)
                val fresh = repo.getBusinessProfile(uid)
                _state.update { it.copy(profile = fresh, message = "Settings saved.") }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not update settings.") }
            }
        }
    }

    fun saveCustomer(customer: Customer, isUpdate: Boolean) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            try {
                if (isUpdate) {
                    repo.updateCustomer(uid, customer)
                } else {
                    repo.createCustomer(uid, customer)
                }
                val list = repo.listCustomers(uid)
                _state.update { it.copy(customers = list, message = if (isUpdate) "Customer updated." else "Customer added.") }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Customer save failed.") }
            }
        }
    }

    fun deleteCustomer(customerId: String) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            try {
                repo.deleteCustomer(uid, customerId)
                _state.update {
                    it.copy(
                        customers = it.customers.filterNot { c -> c.id == customerId },
                        message = "Customer removed.",
                    )
                }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not delete customer.") }
            }
        }
    }

    fun saveProduct(product: Product, isUpdate: Boolean) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            try {
                if (isUpdate) repo.updateProduct(uid, product) else repo.createProduct(uid, product)
                val list = repo.listProducts(uid)
                _state.update { it.copy(products = list, message = if (isUpdate) "Item updated." else "Item added.") }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Product save failed.") }
            }
        }
    }

    fun deleteProduct(productId: String) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            try {
                repo.deleteProduct(uid, productId)
                _state.update {
                    it.copy(
                        products = it.products.filterNot { p -> p.id == productId },
                        message = "Item removed.",
                    )
                }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not delete item.") }
            }
        }
    }

    fun createInvoice(
        invoice: Invoice,
        items: List<InvoiceItem>,
        nextSequenceNumber: Long,
        onSaved: () -> Unit,
    ) {
        val uid = _state.value.user?.uid ?: return
        val entitlement = _state.value.entitlement
        viewModelScope.launch {
            try {
                if (InvoiceTemplates.isPremium(invoice.template)) {
                    if (!entitlement.isPremium) {
                        _state.update { it.copy(error = "Premium templates require an active Premium subscription.") }
                        return@launch
                    }
                    val authCheck = apiClient.authorizeFeature(PremiumFeature.PREMIUM_TEMPLATES)
                    if (authCheck.isFailure) {
                        _state.update { it.copy(error = authCheck.exceptionOrNull()?.message) }
                        return@launch
                    }
                }
                repo.createInvoiceWithItems(uid, invoice, items, nextSequenceNumber)
                val freshProfile = repo.getBusinessProfile(uid)
                val freshInvoices = repo.listInvoices(uid)
                _state.update {
                    it.copy(
                        profile = freshProfile,
                        invoices = freshInvoices,
                        message = "Created ${invoice.invoiceNumber}.",
                    )
                }
                onSaved()
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Failed to create invoice.") }
            }
        }
    }

    fun markInvoiceStatus(invoice: Invoice, status: String) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            try {
                repo.updateInvoiceStatus(uid, invoice, status)
                val fresh = repo.listInvoices(uid)
                _state.update { it.copy(invoices = fresh, message = "Updated ${invoice.invoiceNumber} to $status.") }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not update status.") }
            }
        }
    }

    fun deleteDraft(invoiceId: String) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            try {
                repo.deleteDraftInvoice(uid, invoiceId)
                _state.update {
                    it.copy(
                        invoices = it.invoices.filterNot { inv -> inv.id == invoiceId },
                        message = "Draft deleted.",
                    )
                }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not delete draft.") }
            }
        }
    }

    fun shareInvoicePdf(invoice: Invoice) {
        val uid = _state.value.user?.uid ?: return
        val profile = _state.value.profile ?: return
        viewModelScope.launch {
            try {
                val items = repo.fetchInvoiceItems(uid, invoice.id)
                val file = InvoicePdfGenerator.generateInvoicePdf(context, profile, invoice, items)
                InvoicePdfGenerator.sharePdf(context, file)
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not generate PDF.") }
            }
        }
    }

    fun loadAdvancedAnalytics(year: String) {
        if (!_state.value.entitlement.isPremium) {
            _state.update { it.copy(analytics = null, analyticsError = null) }
            return
        }
        viewModelScope.launch {
            val result = apiClient.fetchAdvancedAnalytics(year)
            result.onSuccess { data ->
                _state.update { it.copy(analytics = data, analyticsError = null) }
            }.onFailure { err ->
                _state.update { it.copy(analytics = null, analyticsError = err.message) }
            }
        }
    }

    fun exportLocalBackup() {
        val s = _state.value
        val uid = s.user?.uid ?: return
        val profile = s.profile ?: return
        viewModelScope.launch {
            try {
                val json = repo.buildBackupJson(uid, profile, s.customers, s.products, s.invoices)
                _state.update { it.copy(exportedBackupJson = json, message = "Backup JSON generated.") }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Backup export failed.") }
            }
        }
    }

    fun restoreLocalBackup(rawJson: String) {
        val s = _state.value
        val uid = s.user?.uid ?: return
        val profile = s.profile ?: return
        viewModelScope.launch {
            try {
                val result = repo.restoreFromBackupJson(
                    uid = uid,
                    rawJson = rawJson,
                    existingCustomerIds = s.customers.map { it.id }.toSet(),
                    existingProductIds = s.products.map { it.id }.toSet(),
                    existingInvoiceIds = s.invoices.map { it.id }.toSet(),
                    nextSequenceNumber = profile.nextInvoiceNumber,
                    isPremium = s.entitlement.isPremium,
                )
                refreshWorkspaceData(uid)
                _state.update {
                    it.copy(
                        message = "Restored ${result.customersRestored} clients, ${result.productsRestored} items, ${result.invoicesRestored} invoices.",
                    )
                }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Restore failed.") }
            }
        }
    }

    fun createCloudBackup(label: String) {
        val s = _state.value
        val uid = s.user?.uid ?: return
        val profile = s.profile ?: return
        viewModelScope.launch {
            try {
                val payloadJson = repo.buildBackupJson(uid, profile, s.customers, s.products, s.invoices)
                val prep = apiClient.prepareCloudBackup(payloadJson)
                if (prep.isFailure) {
                    _state.update { it.copy(error = prep.exceptionOrNull()?.message) }
                    return@launch
                }
                val info = prep.getOrThrow()
                repo.saveCloudBackup(
                    uid,
                    CloudBackupRecord(
                        ownerId = uid,
                        label = label,
                        deviceLabel = android.os.Build.MODEL ?: "Android",
                        checksumSha256 = info.checksumSha256,
                        customersCount = info.customersCount,
                        productsCount = info.productsCount,
                        invoicesCount = info.invoicesCount,
                        payloadSizeBytes = info.payloadSizeBytes,
                        payloadJson = payloadJson,
                    ),
                )
                val list = repo.listCloudBackups(uid)
                _state.update { it.copy(cloudBackups = list, message = "Cloud snapshot verified and saved.") }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Cloud backup failed.") }
            }
        }
    }

    fun deleteCloudBackup(backupId: String) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            try {
                repo.deleteCloudBackup(uid, backupId)
                _state.update {
                    it.copy(
                        cloudBackups = it.cloudBackups.filterNot { b -> b.id == backupId },
                        message = "Cloud snapshot deleted.",
                    )
                }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not delete snapshot.") }
            }
        }
    }

    fun submitSupportTicket(subject: String, category: String, message: String) {
        val uid = _state.value.user?.uid ?: return
        viewModelScope.launch {
            try {
                val authCheck = apiClient.authorizePrioritySupport()
                if (authCheck.isFailure) {
                    _state.update { it.copy(error = authCheck.exceptionOrNull()?.message) }
                    return@launch
                }
                repo.createSupportTicket(
                    uid,
                    SupportTicket(
                        ownerId = uid,
                        subject = subject,
                        category = category,
                        priority = "priority",
                        message = message,
                        status = "open",
                    ),
                )
                val list = repo.listSupportTickets(uid)
                _state.update { it.copy(supportTickets = list, message = "Priority ticket submitted.") }
            } catch (err: Exception) {
                _state.update { it.copy(error = err.message ?: "Could not submit support ticket.") }
            }
        }
    }
}
