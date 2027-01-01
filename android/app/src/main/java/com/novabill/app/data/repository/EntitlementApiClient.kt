package com.novabill.app.data.repository

import com.google.firebase.auth.FirebaseAuth
import com.novabill.app.billing.PremiumFeature
import com.novabill.app.billing.SubscriptionManager
import com.novabill.app.data.model.AgingBucket
import com.novabill.app.data.model.AppEdition
import com.novabill.app.data.model.BillingTransaction
import com.novabill.app.data.model.CustomerConcentration
import com.novabill.app.data.model.EntitlementStatus
import com.novabill.app.data.model.ServerAnalyticsResult
import com.novabill.app.data.model.SubscriptionEntitlement
import com.novabill.app.data.model.TaxLiabilityRow
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

data class CloudBackupPrep(
    val checksumSha256: String,
    val payloadSizeBytes: Long,
    val customersCount: Long,
    val productsCount: Long,
    val invoicesCount: Long,
)

/**
 * Backend authorization & entitlement client matching the Web app's Express endpoints.
 * Falls back safely to FREE when offline or unconfigured — never grants unverified Premium.
 */
class EntitlementApiClient(
    private val baseUrl: String,
    private val auth: FirebaseAuth = FirebaseAuth.getInstance(),
) {
    private val normalizedBaseUrl = baseUrl.trim().trimEnd('/')

    private fun isConfigured(): Boolean =
        normalizedBaseUrl.startsWith("https://") && !normalizedBaseUrl.contains("YOUR_BACKEND_HOST")

    private suspend fun getIdToken(): String {
        val user = auth.currentUser ?: throw IllegalStateException("Please sign in first.")
        return user.getIdToken(false).await().token
            ?: throw IllegalStateException("Unable to retrieve authentication token.")
    }

    private suspend fun executeJson(
        path: String,
        method: String,
        body: JSONObject? = null,
    ): Pair<Int, JSONObject> = withContext(Dispatchers.IO) {
        if (!isConfigured()) {
            throw IllegalStateException("Backend API URL is not configured in strings.xml.")
        }
        val token = getIdToken()
        val conn = (URL("$normalizedBaseUrl$path").openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 10_000
            readTimeout = 15_000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "application/json")
            if (body != null) {
                doOutput = true
            }
        }
        try {
            if (body != null) {
                OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                    writer.write(body.toString())
                }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = if (stream != null) {
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
            } else {
                "{}"
            }
            code to (try { JSONObject(text) } catch (_: Exception) { JSONObject() })
        } finally {
            conn.disconnect()
        }
    }

    suspend fun fetchEntitlement(uid: String): SubscriptionEntitlement {
        return try {
            val (code, json) = executeJson("/api/subscription/status", "GET")
            if (code !in 200..299) return SubscriptionManager.defaultFree(uid)
            val providers = json.optJSONObject("availableProviders")
            val isPremium = json.optBoolean("isPremium", false)
            val statusStr = json.optString("status", "expired")
            val status = when (statusStr) {
                "active" -> EntitlementStatus.ACTIVE
                "cancelled" -> EntitlementStatus.CANCELLED
                else -> EntitlementStatus.EXPIRED
            }
            SubscriptionEntitlement(
                ownerId = uid,
                edition = if (isPremium) AppEdition.PREMIUM else AppEdition.FREE,
                status = status,
                isPremium = isPremium,
                hasHadSubscription = json.optBoolean("hasHadSubscription", false),
                provider = json.optString("provider", "none"),
                productId = json.optString("productId", ""),
                currentPeriodEnd = json.optString("currentPeriodEnd", ""),
                cancelAtPeriodEnd = json.optBoolean("cancelAtPeriodEnd", false),
                verifiedAt = json.optString("verifiedAt", ""),
                billingConfigured = json.optBoolean("billingConfigured", false),
                paymentMode = json.optString("paymentMode", "unconfigured"),
                razorpayConfigured = providers?.optBoolean("razorpay", false) ?: false,
                googlePlayConfigured = providers?.optBoolean("googlePlay", false) ?: false,
                stripeConfigured = providers?.optBoolean("stripe", false) ?: false,
                source = "server",
            )
        } catch (_: Exception) {
            SubscriptionManager.defaultFree(uid)
        }
    }

    suspend fun fetchBillingTransactions(): List<BillingTransaction> {
        return try {
            val (code, json) = executeJson("/api/subscription/transactions", "GET")
            if (code !in 200..299) return emptyList()
            val arr = json.optJSONArray("transactions") ?: return emptyList()
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    add(
                        BillingTransaction(
                            id = o.optString("id"),
                            ownerId = o.optString("ownerId"),
                            provider = o.optString("provider", "razorpay"),
                            productId = o.optString("productId"),
                            cycle = o.optString("cycle", "monthly"),
                            referenceId = o.optString("referenceId"),
                            orderId = o.optString("orderId"),
                            amountInr = o.optDouble("amountInr", 0.0),
                            amountMinor = o.optLong("amountMinor", 0L),
                            currency = o.optString("currency", "INR"),
                            status = o.optString("status", "verified"),
                            mode = o.optString("mode", "test"),
                            createdAt = o.optString("createdAt"),
                        ),
                    )
                }
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    suspend fun authorizeFeature(feature: PremiumFeature): Result<Unit> {
        return try {
            val (code, json) = executeJson(
                "/api/premium/authorize",
                "POST",
                JSONObject().put("feature", feature.wireName),
            )
            if (code in 200..299 && json.optBoolean("authorized", false)) {
                Result.success(Unit)
            } else {
                Result.failure(
                    IllegalStateException(
                        json.optString("message").ifBlank {
                            json.optString("error", "This feature requires an active Premium subscription.")
                        },
                    ),
                )
            }
        } catch (err: Exception) {
            Result.failure(err)
        }
    }

    suspend fun fetchAdvancedAnalytics(year: String): Result<ServerAnalyticsResult> {
        return try {
            val (code, json) = executeJson(
                "/api/premium/analytics",
                "POST",
                JSONObject().put("year", year),
            )
            if (code !in 200..299) {
                return Result.failure(
                    IllegalStateException(
                        json.optString("error", "Advanced analytics require an active Premium subscription."),
                    ),
                )
            }
            val summary = json.optJSONObject("summary") ?: JSONObject()
            val aging = json.optJSONObject("aging") ?: JSONObject()
            fun parseBucket(key: String): AgingBucket {
                val b = aging.optJSONObject(key) ?: JSONObject()
                return AgingBucket(b.optInt("count", 0), b.optDouble("amount", 0.0))
            }
            val topArr = json.optJSONArray("topCustomers")
            val topCustomers = buildList {
                if (topArr != null) {
                    for (i in 0 until topArr.length()) {
                        val o = topArr.optJSONObject(i) ?: continue
                        add(
                            CustomerConcentration(
                                name = o.optString("name"),
                                totalBilled = o.optDouble("totalBilled", 0.0),
                                invoices = o.optInt("invoices", 0),
                                revenueSharePct = o.optDouble("revenueSharePct", 0.0),
                            ),
                        )
                    }
                }
            }
            val taxArr = json.optJSONArray("taxBreakdown")
            val taxBreakdown = buildList {
                if (taxArr != null) {
                    for (i in 0 until taxArr.length()) {
                        val o = taxArr.optJSONObject(i) ?: continue
                        add(
                            TaxLiabilityRow(
                                label = o.optString("label"),
                                rate = o.optDouble("rate", 0.0),
                                taxAmount = o.optDouble("taxAmount", 0.0),
                            ),
                        )
                    }
                }
            }
            Result.success(
                ServerAnalyticsResult(
                    year = json.optString("year", year),
                    activeInvoiceCount = summary.optInt("activeInvoiceCount", 0),
                    paidInvoiceCount = summary.optInt("paidInvoiceCount", 0),
                    grossBilled = summary.optDouble("grossBilled", 0.0),
                    totalCollected = summary.optDouble("totalCollected", 0.0),
                    outstanding = summary.optDouble("outstanding", 0.0),
                    totalDiscounted = summary.optDouble("totalDiscounted", 0.0),
                    collectionRate = summary.optDouble("collectionRate", 0.0),
                    averageInvoiceValue = summary.optDouble("averageInvoiceValue", 0.0),
                    agingCurrent = parseBucket("current"),
                    aging1to30 = parseBucket("days1to30"),
                    aging31to60 = parseBucket("days31to60"),
                    aging61to90 = parseBucket("days61to90"),
                    aging90plus = parseBucket("days90plus"),
                    topCustomers = topCustomers,
                    taxBreakdown = taxBreakdown,
                ),
            )
        } catch (err: Exception) {
            Result.failure(err)
        }
    }

    suspend fun prepareCloudBackup(payloadJson: String): Result<CloudBackupPrep> {
        return try {
            val (code, json) = executeJson(
                "/api/premium/cloud-backup/prepare",
                "POST",
                JSONObject().put("payloadJson", payloadJson),
            )
            if (code !in 200..299 || !json.optBoolean("authorized", false)) {
                return Result.failure(
                    IllegalStateException(
                        json.optString("error", "Cloud backup requires an active Premium subscription."),
                    ),
                )
            }
            Result.success(
                CloudBackupPrep(
                    checksumSha256 = json.optString("checksumSha256"),
                    payloadSizeBytes = json.optLong("payloadSizeBytes", 0L),
                    customersCount = json.optLong("customersCount", 0L),
                    productsCount = json.optLong("productsCount", 0L),
                    invoicesCount = json.optLong("invoicesCount", 0L),
                ),
            )
        } catch (err: Exception) {
            Result.failure(err)
        }
    }

    suspend fun authorizePrioritySupport(): Result<Unit> {
        return try {
            val (code, json) = executeJson("/api/premium/support/authorize", "POST")
            if (code in 200..299 && json.optBoolean("authorized", false)) {
                Result.success(Unit)
            } else {
                Result.failure(
                    IllegalStateException(
                        json.optString("error", "Priority support requires an active Premium subscription."),
                    ),
                )
            }
        } catch (err: Exception) {
            Result.failure(err)
        }
    }

    suspend fun verifyPlayPurchase(
        packageName: String,
        productId: String,
        purchaseToken: String,
    ): Result<String> {
        return try {
            val (code, json) = executeJson(
                "/api/subscription/verify-play-purchase",
                "POST",
                JSONObject()
                    .put("packageName", packageName)
                    .put("productId", productId)
                    .put("purchaseToken", purchaseToken),
            )
            if (code in 200..299) {
                Result.success(json.optString("message", "Subscription verified."))
            } else {
                Result.failure(
                    IllegalStateException(
                        json.optString("error", "Purchase verification is not configured on the server yet."),
                    ),
                )
            }
        } catch (err: Exception) {
            Result.failure(err)
        }
    }
}
