import crypto from 'node:crypto';
import { INDIA_PREMIUM_PLANS, type BillingCycle } from './razorpayServer.ts';

export type VerifiedBillingProvider = 'razorpay' | 'stripe' | 'google_play';
export type TransactionStatus = 'verified' | 'pending' | 'failed' | 'refunded';

export type SubscriptionLifecycleEventType =
  | 'payment.captured'
  | 'payment.pending'
  | 'payment.failed'
  | 'subscription.charged'
  | 'subscription.cancelled'
  | 'subscription.halted'
  | 'subscription.expired'
  | 'refund.processed';

export interface VerifiedPaymentReceipt {
  uid: string;
  provider: VerifiedBillingProvider;
  cycle: BillingCycle;
  paymentReferenceId: string;
  orderReferenceId?: string;
  amountMinor: number;
  currency: 'INR';
  mode: 'test' | 'live';
  paidAtIso: string;
  cancelAtPeriodEnd?: boolean;
}

export interface NormalizedEntitlementWritePayload {
  ownerId: string;
  edition: 'free' | 'premium';
  status: 'active' | 'cancelled' | 'expired';
  provider: VerifiedBillingProvider;
  productId: string;
  currentPeriodEnd: string;
  expiresAtTimestamp: string;
  cancelAtPeriodEnd: boolean;
  verifiedAt: string;
  updatedAt: string;
  lastEventKey?: string;
}

export interface NormalizedBillingTransaction {
  id: string;
  ownerId: string;
  provider: VerifiedBillingProvider;
  productId: string;
  cycle: BillingCycle;
  referenceId: string;
  orderId: string;
  amountInr: number;
  amountMinor: number;
  currency: 'INR';
  status: TransactionStatus;
  mode: 'test' | 'live';
  createdAt: string;
  eventKey?: string;
}

const VALID_PLAN_AMOUNTS = new Map<BillingCycle, number>([
  ['monthly', INDIA_PREMIUM_PLANS.monthly.amountPaise],
  ['yearly', INDIA_PREMIUM_PLANS.yearly.amountPaise],
]);

export function isValidBillingAmount(
  cycle: BillingCycle,
  amountMinor: number,
  currency: string,
): boolean {
  if (currency.toUpperCase() !== 'INR') return false;
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) return false;
  return VALID_PLAN_AMOUNTS.get(cycle) === amountMinor;
}

export function resolveCycleByAmount(amountMinor: number, currency: string): BillingCycle | null {
  if (currency.toUpperCase() !== 'INR') return null;
  if (amountMinor === INDIA_PREMIUM_PLANS.monthly.amountPaise) return 'monthly';
  if (amountMinor === INDIA_PREMIUM_PLANS.yearly.amountPaise) return 'yearly';
  return null;
}

export function buildPaymentIdempotencyKey(
  provider: VerifiedBillingProvider,
  paymentId: string,
): string {
  const safe = paymentId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return `pay:${provider}:${safe}`;
}

export function buildWebhookIdempotencyKey(
  provider: VerifiedBillingProvider,
  eventId: string | undefined,
  rawBody: Buffer,
): string {
  const cleanedId = (eventId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  if (cleanedId) return `wh:${provider}:${cleanedId}`;
  const hash = crypto.createHash('sha256').update(rawBody).digest('hex').slice(0, 32);
  return `wh:${provider}:sha256_${hash}`;
}

/**
 * Bounded idempotency tracker preventing duplicate processing of identical
 * payment verifications or retried webhook deliveries within a server process.
 * For multi-instance production Cloud Run deploys, back these exact keys with
 * a durable Firestore transaction in /users/{uid}/paymentEvents/{eventKey}.
 */
export class IdempotencyGuard {
  private readonly seen = new Map<string, number>();

  constructor(
    private readonly ttlMs: number = 24 * 60 * 60 * 1000,
    private readonly maxEntries: number = 10_000,
  ) {}

  private prune(nowMs: number): void {
    for (const [key, recordedAt] of this.seen) {
      if (nowMs - recordedAt > this.ttlMs) {
        this.seen.delete(key);
      }
    }
    while (this.seen.size > this.maxEntries) {
      const oldestKey = this.seen.keys().next().value;
      if (oldestKey === undefined) break;
      this.seen.delete(oldestKey);
    }
  }

  has(key: string, nowMs: number = Date.now()): boolean {
    this.prune(nowMs);
    return this.seen.has(key);
  }

  /**
   * Returns true if the key was newly recorded; false if it is a duplicate.
   */
  recordOnce(key: string, nowMs: number = Date.now()): boolean {
    this.prune(nowMs);
    if (!key || this.seen.has(key)) return false;
    this.seen.set(key, nowMs);
    return true;
  }
}

export function normalizeRazorpayLifecycleEvent(
  eventName: string,
): SubscriptionLifecycleEventType | null {
  switch (eventName) {
    case 'payment.captured':
    case 'order.paid':
      return 'payment.captured';
    case 'payment.authorized':
      return 'payment.pending';
    case 'payment.failed':
      return 'payment.failed';
    case 'subscription.charged':
    case 'subscription.resumed':
      return 'subscription.charged';
    case 'subscription.cancelled':
    case 'subscription.pending':
      return 'subscription.cancelled';
    case 'subscription.halted':
    case 'subscription.completed':
    case 'subscription.expired':
      return 'subscription.expired';
    case 'refund.processed':
    case 'payment.refunded':
      return 'refund.processed';
    default:
      return null;
  }
}

/**
 * Computes the authoritative UTC entitlement document payload that a privileged
 * server-side IAM Firestore writer commits to /users/{uid}/subscription/current
 * after verifying payment signatures and amounts with the provider.
 */
export function buildVerifiedEntitlementRecord(
  receipt: VerifiedPaymentReceipt,
  nowMs: number = Date.now(),
): NormalizedEntitlementWritePayload {
  if (!receipt.uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(receipt.uid)) {
    throw new Error('Invalid owner identifier for entitlement record.');
  }
  if (!isValidBillingAmount(receipt.cycle, receipt.amountMinor, receipt.currency)) {
    throw new Error('Payment amount or currency does not match NOVA BILL MAKER INR Premium plans.');
  }

  const plan = INDIA_PREMIUM_PLANS[receipt.cycle];
  const baseMs = Number.isFinite(Date.parse(receipt.paidAtIso)) ? Date.parse(receipt.paidAtIso) : nowMs;
  const expiryMs = baseMs + plan.periodDays * 86_400_000;
  const expiryIso = new Date(expiryMs).toISOString();
  const verifiedIso = new Date(nowMs).toISOString();
  const cancelAtPeriodEnd = receipt.cancelAtPeriodEnd === true;

  return {
    ownerId: receipt.uid,
    edition: expiryMs <= nowMs ? 'free' : 'premium',
    status: expiryMs <= nowMs ? 'expired' : cancelAtPeriodEnd ? 'cancelled' : 'active',
    provider: receipt.provider,
    productId: plan.productId,
    currentPeriodEnd: expiryIso,
    expiresAtTimestamp: expiryIso,
    cancelAtPeriodEnd,
    verifiedAt: verifiedIso,
    updatedAt: verifiedIso,
    lastEventKey: buildPaymentIdempotencyKey(receipt.provider, receipt.paymentReferenceId),
  };
}

/**
 * Pure subscription lifecycle reducer handling activation, renewal, cancellation
 * (preserving access until period end), expiry, and immediate refund revocation.
 * Existing user invoices, customers, products, and past backups are never deleted.
 */
export function applySubscriptionLifecycleEvent(params: {
  uid: string;
  provider: VerifiedBillingProvider;
  event: SubscriptionLifecycleEventType;
  cycle: BillingCycle;
  eventKey: string;
  current?: {
    currentPeriodEnd?: string;
    productId?: string;
  } | null;
  occurredAtIso?: string;
  nowMs?: number;
}): {
  entitlement: NormalizedEntitlementWritePayload | null;
  transactionStatus: TransactionStatus;
} {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const eventMs = params.occurredAtIso && Number.isFinite(Date.parse(params.occurredAtIso))
    ? Date.parse(params.occurredAtIso)
    : nowMs;
  const existingExpiryMs = params.current?.currentPeriodEnd
    ? Date.parse(params.current.currentPeriodEnd)
    : NaN;
  const hasActiveExisting = Number.isFinite(existingExpiryMs) && existingExpiryMs > nowMs;
  const plan = INDIA_PREMIUM_PLANS[params.cycle];

  switch (params.event) {
    case 'payment.pending':
      // Pending payments never activate or overwrite an existing subscription entitlement.
      return {
        entitlement: null,
        transactionStatus: 'pending',
      };

    case 'payment.failed':
      // Failed payments never activate or overwrite an existing subscription entitlement.
      return {
        entitlement: null,
        transactionStatus: 'failed',
      };

    case 'payment.captured':
    case 'subscription.charged': {
      // Renewals extend from current period end if still active so no paid days are lost.
      const baseMs = hasActiveExisting ? Math.max(eventMs, existingExpiryMs) : eventMs;
      const newExpiryIso = new Date(baseMs + plan.periodDays * 86_400_000).toISOString();
      return {
        entitlement: {
          ownerId: params.uid,
          edition: 'premium',
          status: 'active',
          provider: params.provider,
          productId: plan.productId,
          currentPeriodEnd: newExpiryIso,
          expiresAtTimestamp: newExpiryIso,
          cancelAtPeriodEnd: false,
          verifiedAt: nowIso,
          updatedAt: nowIso,
          lastEventKey: params.eventKey,
        },
        transactionStatus: 'verified',
      };
    }

    case 'subscription.cancelled': {
      const endIso = hasActiveExisting
        ? new Date(existingExpiryMs).toISOString()
        : nowIso;
      return {
        entitlement: {
          ownerId: params.uid,
          edition: hasActiveExisting ? 'premium' : 'free',
          status: 'cancelled',
          provider: params.provider,
          productId: params.current?.productId || plan.productId,
          currentPeriodEnd: endIso,
          expiresAtTimestamp: endIso,
          cancelAtPeriodEnd: hasActiveExisting,
          verifiedAt: nowIso,
          updatedAt: nowIso,
          lastEventKey: params.eventKey,
        },
        transactionStatus: 'verified',
      };
    }

    case 'subscription.halted':
    case 'subscription.expired': {
      return {
        entitlement: {
          ownerId: params.uid,
          edition: 'free',
          status: 'expired',
          provider: params.provider,
          productId: params.current?.productId || plan.productId,
          currentPeriodEnd: hasActiveExisting ? nowIso : (params.current?.currentPeriodEnd || nowIso),
          expiresAtTimestamp: nowIso,
          cancelAtPeriodEnd: false,
          verifiedAt: nowIso,
          updatedAt: nowIso,
          lastEventKey: params.eventKey,
        },
        transactionStatus: 'failed',
      };
    }

    case 'refund.processed': {
      return {
        entitlement: {
          ownerId: params.uid,
          edition: 'free',
          status: 'cancelled',
          provider: params.provider,
          productId: params.current?.productId || plan.productId,
          currentPeriodEnd: nowIso,
          expiresAtTimestamp: nowIso,
          cancelAtPeriodEnd: false,
          verifiedAt: nowIso,
          updatedAt: nowIso,
          lastEventKey: params.eventKey,
        },
        transactionStatus: 'refunded',
      };
    }
  }
}

/**
 * Normalizes verified billing receipts from Razorpay, Stripe, or Google Play
 * into a single schema for /users/{uid}/billingTransactions/{txId}.
 */
export function buildBillingTransactionRecord(
  receipt: VerifiedPaymentReceipt,
  status: TransactionStatus = 'verified',
): NormalizedBillingTransaction {
  if (!receipt.uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(receipt.uid)) {
    throw new Error('Invalid owner identifier for billing transaction.');
  }
  const safeRef = receipt.paymentReferenceId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!safeRef) {
    throw new Error('A valid payment reference identifier is required.');
  }
  const plan = INDIA_PREMIUM_PLANS[receipt.cycle];
  const createdAt = Number.isFinite(Date.parse(receipt.paidAtIso))
    ? new Date(Date.parse(receipt.paidAtIso)).toISOString()
    : new Date().toISOString();

  return {
    id: `tx_${receipt.provider}_${safeRef}`.slice(0, 128),
    ownerId: receipt.uid,
    provider: receipt.provider,
    productId: plan.productId,
    cycle: receipt.cycle,
    referenceId: receipt.paymentReferenceId.slice(0, 128),
    orderId: (receipt.orderReferenceId || '').slice(0, 128),
    amountInr: Math.round((receipt.amountMinor / 100) * 100) / 100,
    amountMinor: receipt.amountMinor,
    currency: 'INR',
    status,
    mode: receipt.mode,
    createdAt,
    eventKey: buildPaymentIdempotencyKey(receipt.provider, receipt.paymentReferenceId),
  };
}
