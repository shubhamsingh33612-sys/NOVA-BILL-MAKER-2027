package com.novabill.app

import com.novabill.app.billing.PremiumFeature
import com.novabill.app.billing.SubscriptionManager
import com.novabill.app.data.model.AppEdition
import com.novabill.app.data.model.EntitlementStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class SubscriptionEntitlementTest {
    private val nowMs = Instant.parse("2026-12-01T00:00:00Z").toEpochMilli()
    private val futureIso = "2027-01-01T00:00:00Z"
    private val pastIso = "2026-11-01T00:00:00Z"

    @Test
    fun activePremiumWithFutureExpiryGrantsAccess() {
        val ent = SubscriptionManager.evaluateEntitlement(
            uid = "u1",
            rawOwnerId = "u1",
            rawEdition = "premium",
            rawStatus = "active",
            rawExpiryIso = futureIso,
            cancelAtPeriodEnd = false,
            provider = "google_play",
            nowEpochMillis = nowMs,
        )
        assertTrue(ent.isPremium)
        assertEquals(AppEdition.PREMIUM, ent.edition)
        assertEquals(EntitlementStatus.ACTIVE, ent.status)
        assertTrue(SubscriptionManager.isFeatureAllowed(ent, PremiumFeature.CLOUD_BACKUP))
        assertTrue(SubscriptionManager.canUseTemplate(ent, "executive"))
    }

    @Test
    fun activePremiumWithPastExpiryDemotesToExpiredFree() {
        val ent = SubscriptionManager.evaluateEntitlement(
            uid = "u1",
            rawOwnerId = "u1",
            rawEdition = "premium",
            rawStatus = "active",
            rawExpiryIso = pastIso,
            cancelAtPeriodEnd = false,
            nowEpochMillis = nowMs,
        )
        assertFalse(ent.isPremium)
        assertEquals(AppEdition.FREE, ent.edition)
        assertEquals(EntitlementStatus.EXPIRED, ent.status)
        assertTrue(ent.hasHadSubscription)
        assertFalse(SubscriptionManager.canUseTemplate(ent, "aura"))
        assertTrue(SubscriptionManager.canUseTemplate(ent, "modern"))
        assertTrue(SubscriptionManager.canAccessHistoricalInvoices())
    }

    @Test
    fun cancelledPremiumRetainsAccessUntilPeriodEndThenRevokes() {
        val grace = SubscriptionManager.evaluateEntitlement(
            uid = "u1",
            rawOwnerId = "u1",
            rawEdition = "premium",
            rawStatus = "cancelled",
            rawExpiryIso = futureIso,
            cancelAtPeriodEnd = true,
            nowEpochMillis = nowMs,
        )
        assertTrue(grace.isPremium)
        assertEquals(EntitlementStatus.CANCELLED, grace.status)

        val ended = SubscriptionManager.evaluateEntitlement(
            uid = "u1",
            rawOwnerId = "u1",
            rawEdition = "premium",
            rawStatus = "cancelled",
            rawExpiryIso = pastIso,
            cancelAtPeriodEnd = true,
            nowEpochMillis = nowMs,
        )
        assertFalse(ended.isPremium)
        assertEquals(EntitlementStatus.CANCELLED, ended.status)
        // Existing invoice that already used a Premium template remains editable
        assertTrue(SubscriptionManager.canUseTemplate(ended, "corporate", existingInvoiceTemplate = "corporate"))
        assertFalse(SubscriptionManager.canUseTemplate(ended, "corporate", existingInvoiceTemplate = null))
    }

    @Test
    fun ownerMismatchNeverGrantsPremium() {
        val ent = SubscriptionManager.evaluateEntitlement(
            uid = "u1",
            rawOwnerId = "u2",
            rawEdition = "premium",
            rawStatus = "active",
            rawExpiryIso = futureIso,
            cancelAtPeriodEnd = false,
            nowEpochMillis = nowMs,
        )
        assertFalse(ent.isPremium)
        assertEquals(AppEdition.FREE, ent.edition)
    }

    @Test
    fun defaultFreeNeverActivatesPremiumFeatures() {
        val ent = SubscriptionManager.defaultFree("u1")
        assertFalse(ent.isPremium)
        assertFalse(SubscriptionManager.isFeatureAllowed(ent, PremiumFeature.ADVANCED_ANALYTICS))
        assertTrue(SubscriptionManager.canUseTemplate(ent, "classic"))
        assertFalse(SubscriptionManager.canUseTemplate(ent, "executive"))
    }
}
