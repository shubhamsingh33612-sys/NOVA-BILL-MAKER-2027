package com.novabill.app.billing

import android.app.Activity
import android.content.Context
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.novabill.app.data.repository.EntitlementApiClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed interface BillingUiMessage {
    data object Idle : BillingUiMessage
    data class Info(val text: String) : BillingUiMessage
    data class Error(val text: String) : BillingUiMessage
}

/**
 * Real Google Play Billing integration scaffold.
 * Purchases are NEVER trusted client-side: every purchase token is forwarded to
 * POST /api/subscription/verify-play-purchase for backend verification before
 * Premium features unlock.
 */
class PlayBillingManager(
    private val context: Context,
    private val apiClient: EntitlementApiClient,
    private val scope: CoroutineScope,
    private val onEntitlementUpdated: () -> Unit,
) : PurchasesUpdatedListener {

    private val _availableProducts = MutableStateFlow<List<ProductDetails>>(emptyList())
    val availableProducts: StateFlow<List<ProductDetails>> = _availableProducts.asStateFlow()

    private val _connected = MutableStateFlow(false)
    val connected: StateFlow<Boolean> = _connected.asStateFlow()

    private val _message = MutableStateFlow<BillingUiMessage>(BillingUiMessage.Idle)
    val message: StateFlow<BillingUiMessage> = _message.asStateFlow()

    private var billingClient: BillingClient? = null

    fun connect() {
        if (billingClient?.isReady == true) {
            querySubscriptionProducts()
            return
        }
        val client = BillingClient.newBuilder(context)
            .setListener(this)
            .enablePendingPurchases()
            .build()
        billingClient = client
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                    _connected.value = true
                    querySubscriptionProducts()
                } else {
                    _connected.value = false
                    _message.value = BillingUiMessage.Info(
                        "Google Play Billing unavailable on this device (${result.debugMessage.ifBlank { "code ${result.responseCode}" }}).",
                    )
                }
            }

            override fun onBillingServiceDisconnected() {
                _connected.value = false
            }
        })
    }

    private fun querySubscriptionProducts() {
        val client = billingClient ?: return
        val productList = listOf(
            SubscriptionManager.PRODUCT_MONTHLY,
            SubscriptionManager.PRODUCT_YEARLY,
        ).map { id ->
            QueryProductDetailsParams.Product.newBuilder()
                .setProductId(id)
                .setProductType(BillingClient.ProductType.SUBS)
                .build()
        }
        val params = QueryProductDetailsParams.newBuilder()
            .setProductList(productList)
            .build()

        client.queryProductDetailsAsync(params) { result, detailsList ->
            if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                _availableProducts.value = detailsList
            } else {
                _availableProducts.value = emptyList()
            }
        }
    }

    fun launchSubscriptionPurchase(activity: Activity, productId: String) {
        val client = billingClient
        if (client == null || !client.isReady) {
            _message.value = BillingUiMessage.Error(
                "Google Play Billing is not connected. Configure Play Console products and test on a signed device build.",
            )
            return
        }
        val details = _availableProducts.value.firstOrNull { it.productId == productId }
        val offerToken = details?.subscriptionOfferDetails?.firstOrNull()?.offerToken
        if (details == null || offerToken.isNullOrBlank()) {
            _message.value = BillingUiMessage.Error(
                "Subscription product '$productId' is not configured in Google Play Console yet. No purchase was initiated.",
            )
            return
        }

        val productParams = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(details)
            .setOfferToken(offerToken)
            .build()
        val flowParams = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(listOf(productParams))
            .build()
        client.launchBillingFlow(activity, flowParams)
    }

    fun restorePurchases() {
        val client = billingClient
        if (client == null || !client.isReady) {
            _message.value = BillingUiMessage.Error("Connect to Google Play first to check existing subscriptions.")
            return
        }
        val params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.SUBS)
            .build()
        client.queryPurchasesAsync(params) { result, purchases ->
            if (result.responseCode != BillingClient.BillingResponseCode.OK) {
                _message.value = BillingUiMessage.Error("Could not query Google Play purchases.")
                return@queryPurchasesAsync
            }
            if (purchases.isEmpty()) {
                _message.value = BillingUiMessage.Info("No active Google Play subscriptions found.")
                return@queryPurchasesAsync
            }
            purchases.forEach { verifyOnBackend(it) }
        }
    }

    override fun onPurchasesUpdated(result: BillingResult, purchases: MutableList<Purchase>?) {
        when (result.responseCode) {
            BillingClient.BillingResponseCode.OK -> {
                purchases.orEmpty().forEach { purchase ->
                    if (purchase.purchaseState == Purchase.PurchaseState.PURCHASED) {
                        verifyOnBackend(purchase)
                    }
                }
            }
            BillingClient.BillingResponseCode.USER_CANCELED -> {
                _message.value = BillingUiMessage.Info("Purchase cancelled.")
            }
            else -> {
                _message.value = BillingUiMessage.Error(
                    "Purchase failed (${result.debugMessage.ifBlank { "code ${result.responseCode}" }}). Premium was not activated.",
                )
            }
        }
    }

    private fun verifyOnBackend(purchase: Purchase) {
        val productId = purchase.products.firstOrNull().orEmpty()
        if (productId.isBlank() || purchase.purchaseToken.isBlank()) {
            _message.value = BillingUiMessage.Error("Incomplete purchase receipt returned by Google Play.")
            return
        }
        scope.launch(Dispatchers.IO) {
            val result = apiClient.verifyPlayPurchase(
                packageName = context.packageName,
                productId = productId,
                purchaseToken = purchase.purchaseToken,
            )
            result.onSuccess { msg ->
                _message.value = BillingUiMessage.Info(msg)
                onEntitlementUpdated()
            }.onFailure { err ->
                _message.value = BillingUiMessage.Error(
                    err.message ?: "Server verification failed. Premium remains locked until verified.",
                )
            }
        }
    }

    fun disconnect() {
        billingClient?.endConnection()
        billingClient = null
        _connected.value = false
    }
}
