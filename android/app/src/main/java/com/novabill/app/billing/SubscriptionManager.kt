package com.novabill.app.billing

import com.novabill.app.data.model.AppEdition
import com.novabill.app.data.model.EntitlementStatus
import com.novabill.app.data.model.InvoiceTemplates
import com.novabill.app.data.model.SubscriptionEntitlement
import java.time.Instant

enum class PremiumFeature(val wireName: String) {
    PREMIUM_TEMPLATES("premium_templates"),
    ADVANCED_ANALYTICS("advanced_analytics"),
    CLOUD_BACKUP("cloud_backup"),
    MULTI_DEVICE_SYNC("multi_device_sync"),
    PRIORITY_SUPPORT("priority_support"),
}

/**
 * Pure entitlement evaluator matching server.ts UTC expiry semantics.
 * Never activates Premium from client-side flags without verified server state.
 * Existing user records always remain readable after expiry or cancellation.
 */
object SubscriptionManager {
    const val PRODUCT_MONTHLY = "nova_premium_monthly"
    const val PRODUCT_YEARLY = "nova_premium_yearly"
    const val PRICE_MONTHLY_INR = "₹299/month"
    const val PRICE_YEARLY_INR = "₹1,499/year"

    fun defaultFree(ownerId: String): SubscriptionEntitlement = SubscriptionEntitlement(
        ownerId = ownerId,
        edition = AppEdition.FREE,
        status = EntitlementStatus.EXPIRED,
        isPremium = false,
        hasHadSubscription = false,
        provider = "none",
        source = "fallback",
    )

    fun evaluateEntitlement(
        uid: String,
        rawOwnerId: String?,
        rawEdition: String?,
        rawStatus: String?,
        rawExpiryIso: String?,
        cancelAtPeriodEnd: Boolean,
        provider: String = "none",
        productId: String = "",
        nowEpochMillis: Long = System.currentTimeMillis(),
        source: String = "server",
    ): SubscriptionEntitlement {
        if (uid.isBlank() || rawOwnerId != uid) {
            return defaultFree(uid).copy(source = source)
        }

        val expiryMs = try {
            if (rawExpiryIso.isNullOrBlank()) null else Instant.parse(rawExpiryIso).toEpochMilli()
        } catch (_: Exception) {
            null
        }
        val hasFutureExpiry = expiryMs != null && expiryMs > nowEpochMillis
        val editionIsPremium = rawEdition == AppEdition.PREMIUM.wireName

        val resolvedStatus: EntitlementStatus
        val isPremium: Boolean
        when (rawStatus) {
            "active" -> {
                if (editionIsPremium && hasFutureExpiry) {
                    resolvedStatus = EntitlementStatus.ACTIVE
                    isPremium = true
                } else {
                    resolvedStatus = EntitlementStatus.EXPIRED
                    isPremium = false
                }
            }
            "cancelled" -> {
                resolvedStatus = EntitlementStatus.CANCELLED
                isPremium = editionIsPremium && cancelAtPeriodEnd && hasFutureExpiry
            }
            else -> {
                resolvedStatus = EntitlementStatus.EXPIRED
                isPremium = false
            }
        }

        return SubscriptionEntitlement(
            ownerId = uid,
            edition = if (isPremium) AppEdition.PREMIUM else AppEdition.FREE,
            status = resolvedStatus,
            isPremium = isPremium,
            hasHadSubscription = true,
            provider = if (provider == "google_play" || provider == "stripe" || provider == "razorpay") provider else "none",
            productId = productId.take(128),
            currentPeriodEnd = rawExpiryIso.orEmpty(),
            cancelAtPeriodEnd = cancelAtPeriodEnd,
            source = source,
        )
    }

    fun isFeatureAllowed(entitlement: SubscriptionEntitlement, feature: PremiumFeature): Boolean {
        return entitlement.isPremium && entitlement.edition == AppEdition.PREMIUM
    }

    fun canUseTemplate(
        entitlement: SubscriptionEntitlement,
        templateId: String,
        existingInvoiceTemplate: String? = null,
    ): Boolean {
        if (!InvoiceTemplates.isValid(templateId)) return false
        if (!InvoiceTemplates.isPremium(templateId)) return true
        // Preserve access when editing an existing invoice that already used this template.
        if (existingInvoiceTemplate == templateId) return true
        return entitlement.isPremium
    }

    fun canAccessHistoricalInvoices(): Boolean = true

    fun stateLabel(entitlement: SubscriptionEntitlement): String {
        return when {
            entitlement.isPremium && entitlement.status == EntitlementStatus.ACTIVE -> "Active"
            entitlement.status == EntitlementStatus.CANCELLED && entitlement.isPremium ->
                "Cancelled (access until period end)"
            entitlement.status == EntitlementStatus.CANCELLED -> "Cancelled"
            entitlement.hasHadSubscription -> "Expired"
            else -> "Free"
        }
    }
}
