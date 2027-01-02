package com.novabill.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.CreditCard
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Inventory2
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.lifecycle.viewmodel.compose.viewModel
import com.novabill.app.auth.findActivity
import com.novabill.app.billing.PlayBillingManager
import com.novabill.app.ui.screens.AuthScreen
import com.novabill.app.ui.screens.BusinessSetupScreen
import com.novabill.app.ui.screens.CustomersScreen
import com.novabill.app.ui.screens.DashboardScreen
import com.novabill.app.ui.screens.InvoiceMakerScreen
import com.novabill.app.ui.screens.InvoicesScreen
import com.novabill.app.ui.screens.PlansScreen
import com.novabill.app.ui.screens.ProductsScreen
import com.novabill.app.ui.screens.ReportsScreen
import com.novabill.app.ui.screens.SettingsScreen
import com.novabill.app.ui.theme.NovaAuraTheme
import com.novabill.app.ui.theme.NovaBlue
import com.novabill.app.ui.theme.NovaNavy
import com.novabill.app.ui.viewmodel.NovaViewModel

private enum class AndroidRoute(val label: String) {
    Dashboard("Home"),
    Invoices("Invoices"),
    CreateInvoice("New invoice"),
    Customers("Clients"),
    Products("Products"),
    Reports("Reports"),
    Plans("Plans"),
    Settings("Settings"),
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            val appContext = applicationContext
            val vm: NovaViewModel = viewModel { NovaViewModel(appContext) }
            val state by vm.state.collectAsState()
            val darkTheme = state.profile?.themeMode == "dark"

            NovaAuraTheme(darkTheme = darkTheme) {
                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    NovaBillApp(vm = vm)
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NovaBillApp(vm: NovaViewModel) {
    val state by vm.state.collectAsState()
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }
    var route by remember { mutableStateOf(AndroidRoute.Dashboard) }

    val context = androidx.compose.ui.platform.LocalContext.current
    val billingManager = remember(vm) {
        PlayBillingManager(
            context = context,
            apiClient = vm.apiClient,
            scope = scope,
            onEntitlementUpdated = { vm.refreshEntitlement() },
        )
    }
    val billingMessage by billingManager.message.collectAsState()

    DisposableEffect(billingManager) {
        billingManager.connect()
        onDispose { billingManager.disconnect() }
    }

    LaunchedEffect(state.message, state.error) {
        val msg = state.error ?: state.message
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            vm.clearNotices()
        }
    }

    if (state.user == null) {
        val activity = remember(context) { context.findActivity() }
        AuthScreen(
            signingIn = state.signingIn,
            error = state.error,
            onGoogleSignIn = {
                if (activity != null) {
                    vm.signInWithGoogle(activity)
                } else {
                    vm.reportSignInError("Unable to open Google Sign-In because no active screen was found.")
                }
            },
        )
        return
    }

    if (!state.profileChecked) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Loading workspace...", color = NovaNavy, fontWeight = FontWeight.Medium)
        }
        return
    }

    val profile = state.profile
    if (profile == null) {
        BusinessSetupScreen(
            defaultEmail = state.user?.email.orEmpty(),
            defaultOwnerName = state.user?.displayName.orEmpty(),
            loading = state.loading,
            error = state.error,
            onSave = { vm.saveInitialProfile(it) },
            onSignOut = { vm.signOut() },
        )
        return
    }

    val bottomTabs = listOf(
        AndroidRoute.Dashboard to Icons.Default.Dashboard,
        AndroidRoute.Invoices to Icons.Default.Description,
        AndroidRoute.Customers to Icons.Default.People,
        AndroidRoute.Reports to Icons.Default.BarChart,
        AndroidRoute.Plans to Icons.Default.CreditCard,
    )

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("NOVA BILL MAKER", fontWeight = FontWeight.Bold, color = NovaNavy)
                    }
                },
                actions = {
                    TextButton(onClick = { route = AndroidRoute.Plans }) {
                        Text(
                            if (state.entitlement.isPremium) "Premium" else "Free",
                            color = NovaBlue,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    IconButton(onClick = { route = AndroidRoute.Products }) {
                        Icon(Icons.Default.Inventory2, contentDescription = "Products")
                    }
                    IconButton(onClick = { route = AndroidRoute.Settings }) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.White),
            )
        },
        bottomBar = {
            NavigationBar(containerColor = Color.White) {
                bottomTabs.forEach { (tab, icon) ->
                    NavigationBarItem(
                        selected = route == tab || (route == AndroidRoute.CreateInvoice && tab == AndroidRoute.Invoices),
                        onClick = { route = tab },
                        icon = { Icon(icon, contentDescription = tab.label) },
                        label = { Text(tab.label) },
                    )
                }
            }
        },
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            when (route) {
                AndroidRoute.Dashboard -> DashboardScreen(
                    profile = profile,
                    invoices = state.invoices,
                    customersCount = state.customers.size,
                    productsCount = state.products.size,
                    entitlement = state.entitlement,
                    onCreateInvoice = { route = AndroidRoute.CreateInvoice },
                    onOpenPlans = { route = AndroidRoute.Plans },
                    onOpenProducts = { route = AndroidRoute.Products },
                    onOpenSettings = { route = AndroidRoute.Settings },
                    onSharePdf = { vm.shareInvoicePdf(it) },
                )
                AndroidRoute.Invoices -> InvoicesScreen(
                    invoices = state.invoices,
                    onNewInvoice = { route = AndroidRoute.CreateInvoice },
                    onMarkPaid = { vm.markInvoiceStatus(it, "paid") },
                    onDeleteDraft = { vm.deleteDraft(it.id) },
                    onSharePdf = { vm.shareInvoicePdf(it) },
                )
                AndroidRoute.CreateInvoice -> InvoiceMakerScreen(
                    profile = profile,
                    customers = state.customers,
                    products = state.products,
                    entitlement = state.entitlement,
                    onOpenPlans = { route = AndroidRoute.Plans },
                    onCancel = { route = AndroidRoute.Invoices },
                    onSave = { inv, items, nextSeq ->
                        vm.createInvoice(inv, items, nextSeq) {
                            route = AndroidRoute.Invoices
                        }
                    },
                )
                AndroidRoute.Customers -> CustomersScreen(
                    customers = state.customers,
                    onSave = { cust, isUpdate -> vm.saveCustomer(cust, isUpdate) },
                    onDelete = { vm.deleteCustomer(it) },
                )
                AndroidRoute.Products -> ProductsScreen(
                    products = state.products,
                    currency = profile.currency,
                    onSave = { prod, isUpdate -> vm.saveProduct(prod, isUpdate) },
                    onDelete = { vm.deleteProduct(it) },
                )
                AndroidRoute.Reports -> ReportsScreen(
                    invoices = state.invoices,
                    currency = profile.currency,
                    entitlement = state.entitlement,
                    analytics = state.analytics,
                    analyticsError = state.analyticsError,
                    onLoadAnalytics = { vm.loadAdvancedAnalytics(it) },
                    onOpenPlans = { route = AndroidRoute.Plans },
                )
                AndroidRoute.Plans -> PlansScreen(
                    entitlement = state.entitlement,
                    refreshing = state.refreshingEntitlement,
                    billingMessage = billingMessage,
                    cloudBackups = state.cloudBackups,
                    supportTickets = state.supportTickets,
                    onRefreshEntitlement = { vm.refreshEntitlement() },
                    onLaunchPlayPurchase = { act, pid -> billingManager.launchSubscriptionPurchase(act, pid) },
                    onRestorePurchases = { billingManager.restorePurchases() },
                    onCreateCloudBackup = { vm.createCloudBackup(it) },
                    onDeleteCloudBackup = { vm.deleteCloudBackup(it) },
                    onSubmitTicket = { s, c, m -> vm.submitSupportTicket(s, c, m) },
                )
                AndroidRoute.Settings -> SettingsScreen(
                    profile = profile,
                    entitlement = state.entitlement,
                    exportedBackupJson = state.exportedBackupJson,
                    onSaveProfile = { vm.updateProfile(it) },
                    onExportLocalBackup = { vm.exportLocalBackup() },
                    onRestoreLocalBackup = { vm.restoreLocalBackup(it) },
                    onOpenPlans = { route = AndroidRoute.Plans },
                    onSignOut = { vm.signOut() },
                )
            }
        }
    }
}
