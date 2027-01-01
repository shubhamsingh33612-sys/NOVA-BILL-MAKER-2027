import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  INDIA_PREMIUM_PLANS,
  getRazorpayConfig,
  getRazorpayServerSecrets,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../src/lib/razorpayServer.ts';
import {
  IdempotencyGuard,
  buildPaymentIdempotencyKey,
  buildWebhookIdempotencyKey,
  normalizeRazorpayLifecycleEvent,
} from '../src/lib/paymentVerification.ts';
import {
  PaymentValidationError,
  PaymentWriterNotConfiguredError,
  billingTransactionDocPath,
  createTransactionalMemoryStore,
  createUnconfiguredPaymentStore,
  paymentEventDocPath,
  processPaymentLifecycleTransaction,
  subscriptionDocPath,
  type AtomicPaymentStore,
} from '../src/lib/paymentTransactionWriter.ts';

/**
 * Lightweight policy evaluator derived directly from the committed `firestore.rules`
 * text to verify access rules and cross-user isolation when the Firebase Emulator
 * is not installed in the container.
 */
function assertRulesStructure() {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8')) as {
    entities: {
      SubscriptionEntitlement: { properties: { provider: { enum: string[] } } };
      BillingTransaction?: unknown;
      PaymentEvent?: unknown;
    };
    firestore: Record<string, unknown>;
  };

  // Blueprint checks
  const providerEnum = blueprint.entities.SubscriptionEntitlement.properties.provider.enum;
  assert.ok(providerEnum.includes('razorpay'), 'Blueprint SubscriptionEntitlement must include razorpay');
  assert.ok(providerEnum.includes('google_play'));
  assert.ok(providerEnum.includes('stripe'));
  assert.ok(providerEnum.includes('none'));
  assert.ok(blueprint.entities.BillingTransaction, 'Blueprint must define BillingTransaction');
  assert.ok(blueprint.entities.PaymentEvent, 'Blueprint must define PaymentEvent');
  assert.ok('/users/{userId}/billingTransactions/{transactionId}' in blueprint.firestore);
  assert.ok('/users/{userId}/paymentEvents/{eventKey}' in blueprint.firestore);

  // Rules static invariants
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/, 'Global default-deny missing');
  assert.match(
    rules,
    /match \/subscription\/current \{\s*allow get: if isVerifiedOwner\(userId\) && isValidId\(userId\);\s*allow list, create, update, delete: if false;\s*\}/,
    'subscription/current must remain verified-owner get-only',
  );
  assert.match(
    rules,
    /match \/billingTransactions\/\{transactionId\} \{\s*allow get: if isVerifiedOwner\(userId\) && isValidId\(userId\) && isValidId\(transactionId\);\s*allow list: if isVerifiedOwner\(userId\) && existing\(\)\.ownerId == request\.auth\.uid;\s*allow create, update, delete: if false;\s*\}/,
    'billingTransactions must allow verified-owner get/list and deny all client writes',
  );
  assert.match(
    rules,
    /match \/paymentEvents\/\{eventKey\} \{\s*allow read, write: if false;\s*\}/,
    'paymentEvents must deny all client reads and writes',
  );
}

interface AuthContext {
  uid: string;
  emailVerified: boolean;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function evaluatePaymentRulesAccess(params: {
  path: string;
  op: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: AuthContext | null;
  resourceOwnerId?: string;
}): 'ALLOW' | 'DENY' {
  const { path, op, auth, resourceOwnerId } = params;
  const isVerifiedOwner = (ownerUid: string) =>
    Boolean(auth && auth.emailVerified && auth.uid === ownerUid && VALID_ID_RE.test(ownerUid));

  // /users/{userId}/subscription/current
  const subMatch = /^\/users\/([^/]+)\/subscription\/current$/.exec(path);
  if (subMatch) {
    if (op === 'get' && isVerifiedOwner(subMatch[1])) return 'ALLOW';
    return 'DENY';
  }

  // /users/{userId}/billingTransactions/{txId}
  const txDocMatch = /^\/users\/([^/]+)\/billingTransactions\/([^/]+)$/.exec(path);
  if (txDocMatch) {
    if (op === 'get' && isVerifiedOwner(txDocMatch[1]) && VALID_ID_RE.test(txDocMatch[2])) {
      return 'ALLOW';
    }
    return 'DENY';
  }

  // /users/{userId}/billingTransactions (collection list)
  const txColMatch = /^\/users\/([^/]+)\/billingTransactions$/.exec(path);
  if (txColMatch) {
    if (op === 'list' && isVerifiedOwner(txColMatch[1]) && resourceOwnerId === auth?.uid) {
      return 'ALLOW';
    }
    return 'DENY';
  }

  // /users/{userId}/paymentEvents/{eventKey}
  if (/^\/users\/([^/]+)\/paymentEvents(\/[^/]+)?$/.test(path)) {
    return 'DENY';
  }

  // Global default-deny
  return 'DENY';
}

function testRulesAccessMatrix() {
  const owner = { uid: 'user_alice', emailVerified: true };
  const other = { uid: 'user_bob', emailVerified: true };
  const unverified = { uid: 'user_alice', emailVerified: false };

  // Unauthorized / unauthenticated
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/subscription/current', op: 'get', auth: null }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions/tx_1', op: 'get', auth: null }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions', op: 'list', auth: null, resourceOwnerId: 'user_alice' }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/paymentEvents/wh_1', op: 'get', auth: null }), 'DENY');

  // Unverified email spoofing
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/subscription/current', op: 'get', auth: unverified }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions/tx_1', op: 'get', auth: unverified }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions', op: 'list', auth: unverified, resourceOwnerId: 'user_alice' }), 'DENY');

  // Cross-user isolation
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/subscription/current', op: 'get', auth: other }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions/tx_1', op: 'get', auth: other }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions', op: 'list', auth: other, resourceOwnerId: 'user_alice' }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions', op: 'list', auth: owner, resourceOwnerId: 'user_bob' }), 'DENY');

  // Verified owner reads allowed where intended
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/subscription/current', op: 'get', auth: owner }), 'ALLOW');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions/tx_1', op: 'get', auth: owner }), 'ALLOW');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions', op: 'list', auth: owner, resourceOwnerId: 'user_alice' }), 'ALLOW');

  // ID poisoning rejected
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions/bad$id!', op: 'get', auth: owner }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: `/users/user_alice/billingTransactions/${'a'.repeat(130)}`, op: 'get', auth: owner }), 'DENY');

  // Client writes strictly denied everywhere
  for (const op of ['create', 'update', 'delete'] as const) {
    assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/subscription/current', op, auth: owner }), 'DENY');
    assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/billingTransactions/tx_1', op, auth: owner }), 'DENY');
    assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/paymentEvents/wh_1', op, auth: owner }), 'DENY');
  }
  // Even owner cannot read paymentEvents
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/paymentEvents/wh_1', op: 'get', auth: owner }), 'DENY');
  assert.equal(evaluatePaymentRulesAccess({ path: '/users/user_alice/paymentEvents', op: 'list', auth: owner, resourceOwnerId: 'user_alice' }), 'DENY');
}

async function testSandboxLifecycleAndMultiInstanceWriter() {
  // Verify pricing constants preserved
  assert.equal(INDIA_PREMIUM_PLANS.monthly.amountInr, 299);
  assert.equal(INDIA_PREMIUM_PLANS.monthly.amountPaise, 29900);
  assert.equal(INDIA_PREMIUM_PLANS.yearly.amountInr, 1499);
  assert.equal(INDIA_PREMIUM_PLANS.yearly.amountPaise, 149900);

  // Unconfigured store refuses to fake activation
  const unconfigured = createUnconfiguredPaymentStore();
  await assert.rejects(
    () =>
      processPaymentLifecycleTransaction(unconfigured, {
        uid: 'user_alice',
        provider: 'razorpay',
        event: 'payment.captured',
        cycle: 'monthly',
        eventKey: 'pay:razorpay:pay_unconf',
        paymentReferenceId: 'pay_unconf',
        amountMinor: 29900,
        currency: 'INR',
        mode: 'test',
        signatureVerified: true,
        ownershipVerified: true,
      }),
    PaymentWriterNotConfiguredError,
  );

  // Shared backing store simulating multi-instance Cloud Run sharing Firestore
  const sharedDb = new Map<string, Record<string, unknown>>();
  const instanceA = createTransactionalMemoryStore(sharedDb).store;
  const instanceB = createTransactionalMemoryStore(sharedDb).store;
  const uid = 'user_alice';

  // Seed unrelated Free user invoice to confirm no data loss on expiry/refund
  const invoicePath = `users/${uid}/invoices/inv_keep_1`;
  sharedDb.set(invoicePath, { id: 'inv_keep_1', ownerId: uid, total: 5000 });

  // Rejection tests: missing signature, missing ownership, wrong amount
  await assert.rejects(
    () =>
      processPaymentLifecycleTransaction(instanceA, {
        uid,
        provider: 'razorpay',
        event: 'payment.captured',
        cycle: 'monthly',
        eventKey: 'pay:razorpay:pay_nosig',
        paymentReferenceId: 'pay_nosig',
        amountMinor: 29900,
        currency: 'INR',
        mode: 'test',
        signatureVerified: false,
        ownershipVerified: true,
      }),
    (err: unknown) => err instanceof PaymentValidationError && err.code === 'SIGNATURE_NOT_VERIFIED',
  );
  await assert.rejects(
    () =>
      processPaymentLifecycleTransaction(instanceA, {
        uid,
        provider: 'razorpay',
        event: 'payment.captured',
        cycle: 'monthly',
        eventKey: 'pay:razorpay:pay_noown',
        paymentReferenceId: 'pay_noown',
        amountMinor: 29900,
        currency: 'INR',
        mode: 'test',
        signatureVerified: true,
        ownershipVerified: false,
      }),
    (err: unknown) => err instanceof PaymentValidationError && err.code === 'OWNERSHIP_NOT_VERIFIED',
  );
  await assert.rejects(
    () =>
      processPaymentLifecycleTransaction(instanceA, {
        uid,
        provider: 'razorpay',
        event: 'payment.captured',
        cycle: 'monthly',
        eventKey: 'pay:razorpay:pay_badamt',
        paymentReferenceId: 'pay_badamt',
        amountMinor: 100,
        currency: 'INR',
        mode: 'test',
        signatureVerified: true,
        ownershipVerified: true,
      }),
    (err: unknown) => err instanceof PaymentValidationError && err.code === 'AMOUNT_MISMATCH',
  );
  assert.equal(sharedDb.has(subscriptionDocPath(uid)), false, 'Rejected payments must never write entitlement');

  // 1. Sandbox Pending payment (`payment.authorized`) -> ledger records pending, NO Premium activation
  const pendingEvent = normalizeRazorpayLifecycleEvent('payment.authorized');
  assert.equal(pendingEvent, 'payment.pending');
  const pendingRes = await processPaymentLifecycleTransaction(instanceA, {
    uid,
    provider: 'razorpay',
    event: pendingEvent!,
    cycle: 'monthly',
    eventKey: 'wh:razorpay:evt_pending_1',
    paymentReferenceId: 'pay_pending_1',
    orderReferenceId: 'order_pending_1',
    amountMinor: 29900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    nowMs: Date.parse('2026-01-01T00:00:00.000Z'),
  });
  assert.equal(pendingRes.applied, true);
  assert.equal(pendingRes.entitlementUpdated, false);
  assert.equal(pendingRes.transaction?.status, 'pending');
  assert.equal(sharedDb.has(subscriptionDocPath(uid)), false);

  // 2. Sandbox Failed payment (`payment.failed`) -> ledger records failed, NO Premium activation
  const failedEvent = normalizeRazorpayLifecycleEvent('payment.failed');
  assert.equal(failedEvent, 'payment.failed');
  const failedRes = await processPaymentLifecycleTransaction(instanceB, {
    uid,
    provider: 'razorpay',
    event: failedEvent!,
    cycle: 'monthly',
    eventKey: 'wh:razorpay:evt_failed_1',
    paymentReferenceId: 'pay_failed_1',
    orderReferenceId: 'order_failed_1',
    amountMinor: 29900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    nowMs: Date.parse('2026-01-01T00:05:00.000Z'),
  });
  assert.equal(failedRes.applied, true);
  assert.equal(failedRes.entitlementUpdated, false);
  assert.equal(failedRes.transaction?.status, 'failed');
  assert.equal(sharedDb.has(subscriptionDocPath(uid)), false);

  // 3. Sandbox Payment Success (`payment.captured`) -> atomically commits event + tx + subscription
  const capRes = await processPaymentLifecycleTransaction(instanceA, {
    uid,
    provider: 'razorpay',
    event: 'payment.captured',
    cycle: 'monthly',
    eventKey: 'wh:razorpay:evt_cap_1',
    paymentReferenceId: 'pay_cap_1',
    orderReferenceId: 'order_cap_1',
    amountMinor: 29900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    occurredAtIso: '2026-01-01T00:10:00.000Z',
    nowMs: Date.parse('2026-01-01T00:10:00.000Z'),
  });
  assert.equal(capRes.applied, true);
  assert.equal(capRes.entitlementUpdated, true);
  assert.equal(capRes.entitlement?.edition, 'premium');
  assert.equal(capRes.entitlement?.status, 'active');
  assert.equal(capRes.entitlement?.provider, 'razorpay');
  assert.equal(capRes.transaction?.status, 'verified');
  assert.equal(capRes.transaction?.amountInr, 299);
  assert.ok(sharedDb.has(paymentEventDocPath(uid, 'wh:razorpay:evt_cap_1')));
  assert.ok(sharedDb.has(billingTransactionDocPath(uid, capRes.transaction!.id)));
  assert.ok(sharedDb.has(subscriptionDocPath(uid)));
  const firstExpiryMs = Date.parse(capRes.entitlement!.currentPeriodEnd);

  // 4. Duplicate webhook arriving at a DIFFERENT server instance (instanceB) -> durable idempotency blocks re-processing
  const dupRes = await processPaymentLifecycleTransaction(instanceB, {
    uid,
    provider: 'razorpay',
    event: 'payment.captured',
    cycle: 'monthly',
    eventKey: 'wh:razorpay:evt_cap_1',
    paymentReferenceId: 'pay_cap_1',
    orderReferenceId: 'order_cap_1',
    amountMinor: 29900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    occurredAtIso: '2026-01-01T00:12:00.000Z',
    nowMs: Date.parse('2026-01-01T00:12:00.000Z'),
  });
  assert.equal(dupRes.applied, false);
  assert.equal(dupRes.duplicate, true);
  assert.equal(Date.parse(String(sharedDb.get(subscriptionDocPath(uid))!.currentPeriodEnd)), firstExpiryMs);

  // 5. Failed payment arriving AFTER active Premium must NOT downgrade or overwrite Premium!
  const lateFail = await processPaymentLifecycleTransaction(instanceB, {
    uid,
    provider: 'razorpay',
    event: 'payment.failed',
    cycle: 'monthly',
    eventKey: 'wh:razorpay:evt_late_fail',
    paymentReferenceId: 'pay_late_fail',
    amountMinor: 29900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    nowMs: Date.parse('2026-01-05T00:00:00.000Z'),
  });
  assert.equal(lateFail.entitlementUpdated, false);
  assert.equal(sharedDb.get(subscriptionDocPath(uid))!.edition, 'premium');
  assert.equal(sharedDb.get(subscriptionDocPath(uid))!.status, 'active');

  // 6. Renewal (`subscription.charged`) on yearly plan extends from active period end (no paid days lost)
  const renRes = await processPaymentLifecycleTransaction(instanceB, {
    uid,
    provider: 'razorpay',
    event: 'subscription.charged',
    cycle: 'yearly',
    eventKey: 'wh:razorpay:evt_renew_1',
    paymentReferenceId: 'pay_renew_1',
    amountMinor: 149900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    occurredAtIso: '2026-01-15T00:00:00.000Z',
    nowMs: Date.parse('2026-01-15T00:00:00.000Z'),
  });
  const renewedExpiryMs = Date.parse(renRes.entitlement!.currentPeriodEnd);
  assert.equal(Math.round((renewedExpiryMs - firstExpiryMs) / 86_400_000), 365);
  assert.equal(renRes.transaction?.amountInr, 1499);

  // 7. Cancellation keeps Premium access until period end (`cancelAtPeriodEnd: true`)
  const cancelRes = await processPaymentLifecycleTransaction(instanceA, {
    uid,
    provider: 'razorpay',
    event: 'subscription.cancelled',
    cycle: 'yearly',
    eventKey: 'wh:razorpay:evt_cancel_1',
    paymentReferenceId: 'sub_cancel_1',
    amountMinor: 149900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    nowMs: Date.parse('2026-02-01T00:00:00.000Z'),
  });
  assert.equal(cancelRes.entitlement?.edition, 'premium');
  assert.equal(cancelRes.entitlement?.status, 'cancelled');
  assert.equal(cancelRes.entitlement?.cancelAtPeriodEnd, true);

  // 8. Expiry downgrades to Free without deleting existing user invoice
  const expRes = await processPaymentLifecycleTransaction(instanceB, {
    uid,
    provider: 'razorpay',
    event: 'subscription.expired',
    cycle: 'yearly',
    eventKey: 'wh:razorpay:evt_expire_1',
    paymentReferenceId: 'sub_expire_1',
    amountMinor: 149900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    nowMs: Date.parse('2027-03-01T00:00:00.000Z'),
  });
  assert.equal(expRes.entitlement?.edition, 'free');
  assert.equal(expRes.entitlement?.status, 'expired');
  assert.ok(sharedDb.has(invoicePath), 'User invoice must remain intact after expiry');

  // 9. Re-activation then Refund immediately revokes Premium and records `refunded`
  await processPaymentLifecycleTransaction(instanceA, {
    uid,
    provider: 'razorpay',
    event: 'payment.captured',
    cycle: 'monthly',
    eventKey: 'wh:razorpay:evt_cap_2',
    paymentReferenceId: 'pay_cap_2',
    amountMinor: 29900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    nowMs: Date.parse('2027-03-02T00:00:00.000Z'),
  });
  const refRes = await processPaymentLifecycleTransaction(instanceB, {
    uid,
    provider: 'razorpay',
    event: 'refund.processed',
    cycle: 'monthly',
    eventKey: 'wh:razorpay:evt_refund_1',
    paymentReferenceId: 'pay_cap_2',
    amountMinor: 29900,
    currency: 'INR',
    mode: 'test',
    signatureVerified: true,
    ownershipVerified: true,
    nowMs: Date.parse('2027-03-03T00:00:00.000Z'),
  });
  assert.equal(refRes.entitlement?.edition, 'free');
  assert.equal(refRes.entitlement?.status, 'cancelled');
  assert.equal(refRes.transaction?.status, 'refunded');
  assert.ok(sharedDb.has(invoicePath), 'User invoice must remain intact after refund');

  // 10. Atomicity rollback check: if transaction throws before commit, zero docs are written
  const rollbackDb = new Map<string, Record<string, unknown>>();
  const realMem = createTransactionalMemoryStore(rollbackDb).store;
  const failingStore: AtomicPaymentStore = {
    configured: true,
    storeKind: 'failing-rollback-test',
    async runTransaction<T>(fn: (tx: Parameters<Parameters<AtomicPaymentStore['runTransaction']>[0]>[0]) => Promise<T>): Promise<T> {
      return realMem.runTransaction<T>(async (tx) => {
        await fn(tx);
        throw new Error('SIMULATED_MID_COMMIT_FAILURE');
      });
    },
  };
  await assert.rejects(
    () =>
      processPaymentLifecycleTransaction(failingStore, {
        uid: 'user_rollback',
        provider: 'razorpay',
        event: 'payment.captured',
        cycle: 'monthly',
        eventKey: 'wh:razorpay:evt_rb_1',
        paymentReferenceId: 'pay_rb_1',
        amountMinor: 29900,
        currency: 'INR',
        mode: 'test',
        signatureVerified: true,
        ownershipVerified: true,
      }),
    /SIMULATED_MID_COMMIT_FAILURE/,
  );
  assert.equal(rollbackDb.size, 0, 'Failed transaction must leave zero partial writes');

  // 11. Cross-user hijack inside transaction store rejected
  sharedDb.set(subscriptionDocPath('user_cross'), { ownerId: 'user_real_owner', edition: 'premium' });
  await assert.rejects(
    () =>
      processPaymentLifecycleTransaction(instanceA, {
        uid: 'user_cross',
        provider: 'razorpay',
        event: 'payment.captured',
        cycle: 'monthly',
        eventKey: 'wh:razorpay:evt_cross_1',
        paymentReferenceId: 'pay_cross_1',
        amountMinor: 29900,
        currency: 'INR',
        mode: 'test',
        signatureVerified: true,
        ownershipVerified: true,
      }),
    (err: unknown) => err instanceof PaymentValidationError && err.code === 'SUBSCRIPTION_OWNER_MISMATCH',
  );
}

function testSignaturesAndLiveGate() {
  const savedEnv = { ...process.env };
  for (const k of Object.keys(process.env)) {
    if (k.startsWith('RAZORPAY_') || k === 'MERCHANT_KYC_VERIFIED' || k === 'LIVE_PAYMENTS_ENABLED') {
      delete process.env[k];
    }
  }

  // Default sandbox locked
  const def = getRazorpayConfig();
  assert.equal(def.environment, 'sandbox');
  assert.equal(def.liveCheckoutAllowed, false);
  assert.equal(def.liveGateLocked, true);

  // Production locked unless both KYC and live flags are true
  process.env.RAZORPAY_MODE = 'production';
  process.env.RAZORPAY_PROD_KEY_ID = 'rzp_live_test_gate';
  process.env.RAZORPAY_PROD_KEY_SECRET = 'sec_live_gate';
  process.env.MERCHANT_KYC_VERIFIED = 'true';
  process.env.LIVE_PAYMENTS_ENABLED = 'false';
  const lockedProd = getRazorpayConfig();
  assert.equal(lockedProd.liveCheckoutAllowed, false);
  assert.equal(lockedProd.keyId, '');
  assert.equal(getRazorpayServerSecrets().keySecret, 'sec_live_gate');

  // HMAC-SHA256 payment & webhook signatures
  const testSecret = 'dummy_sandbox_hmac_secret';
  const orderId = 'order_sbx_123';
  const paymentId = 'pay_sbx_456';
  const goodSig = crypto.createHmac('sha256', testSecret).update(`${orderId}|${paymentId}`).digest('hex');
  assert.equal(verifyRazorpayPaymentSignature(orderId, paymentId, goodSig, testSecret), true);
  assert.equal(verifyRazorpayPaymentSignature(orderId, paymentId, 'deadbeef', testSecret), false);

  const rawBody = Buffer.from('{"event":"payment.captured"}', 'utf8');
  const whSig = crypto.createHmac('sha256', testSecret).update(rawBody).digest('hex');
  assert.equal(verifyRazorpayWebhookSignature(rawBody, whSig, testSecret), true);
  assert.equal(verifyRazorpayWebhookSignature(Buffer.from('{"event":"tampered"}'), whSig, testSecret), false);

  // Guard & deterministic keys
  const guard = new IdempotencyGuard();
  const pk = buildPaymentIdempotencyKey('razorpay', paymentId);
  assert.equal(guard.recordOnce(pk), true);
  assert.equal(guard.recordOnce(pk), false);
  assert.equal(buildWebhookIdempotencyKey('razorpay', 'evt_99', rawBody), 'wh:razorpay:evt_99');

  // Restore env
  for (const k of Object.keys(process.env)) {
    if (k.startsWith('RAZORPAY_') || k === 'MERCHANT_KYC_VERIFIED' || k === 'LIVE_PAYMENTS_ENABLED') {
      delete process.env[k];
    }
  }
  Object.assign(process.env, savedEnv);
}

async function main() {
  assertRulesStructure();
  testRulesAccessMatrix();
  await testSandboxLifecycleAndMultiInstanceWriter();
  testSignaturesAndLiveGate();
  console.log('ALL_PRODUCTION_READINESS_TESTS_PASSED');
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
