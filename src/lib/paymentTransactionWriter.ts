import {
  applySubscriptionLifecycleEvent,
  buildBillingTransactionRecord,
  isValidBillingAmount,
  type NormalizedBillingTransaction,
  type NormalizedEntitlementWritePayload,
  type SubscriptionLifecycleEventType,
  type VerifiedBillingProvider,
} from './paymentVerification.ts';
import type { BillingCycle } from './razorpayServer.ts';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export interface PaymentEventRecord {
  eventKey: string;
  ownerId: string;
  provider: VerifiedBillingProvider;
  event: SubscriptionLifecycleEventType;
  paymentReferenceId: string;
  orderReferenceId: string;
  transactionId: string;
  cycle: BillingCycle;
  amountMinor: number;
  currency: 'INR';
  mode: 'test' | 'live';
  signatureVerified: true;
  ownershipVerified: true;
  entitlementUpdated: boolean;
  processedAt: string;
}

export interface AtomicPaymentTransactionContext {
  get(docPath: string): Promise<Record<string, unknown> | null>;
  create(docPath: string, data: Record<string, unknown>): void;
  set(docPath: string, data: Record<string, unknown>): void;
}

/**
 * Minimal transactional store contract matching Firestore `runTransaction`.
 * On a user-owned upgraded GCP project with IAM (`roles/datastore.user`),
 * pass a thin adapter wrapping `getFirestore(app, databaseId).runTransaction`.
 * On Google-hosted Starter Tier projects, the default unconfigured store
 * returns `ENTITLEMENT_WRITER_REQUIRED` without attempting ungranted IAM calls.
 */
export interface AtomicPaymentStore {
  readonly configured: boolean;
  readonly storeKind: string;
  runTransaction<T>(fn: (tx: AtomicPaymentTransactionContext) => Promise<T>): Promise<T>;
}

export class PaymentWriterNotConfiguredError extends Error {
  readonly code = 'ENTITLEMENT_WRITER_REQUIRED';
  constructor(message?: string) {
    super(
      message ||
        'A privileged server-side IAM Firestore transaction writer is required to commit subscription, billing transaction, and durable payment event records.',
    );
    this.name = 'PaymentWriterNotConfiguredError';
  }
}

export class PaymentValidationError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  constructor(code: string, message: string, httpStatus: number = 400) {
    super(message);
    this.name = 'PaymentValidationError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

/**
 * Safe default store for environments without privileged server IAM access
 * (such as Google-hosted Starter Tier projects). Never fakes persistence or
 * activates Premium.
 */
export function createUnconfiguredPaymentStore(): AtomicPaymentStore {
  return {
    configured: false,
    storeKind: 'unconfigured',
    async runTransaction<T>(): Promise<T> {
      throw new PaymentWriterNotConfiguredError();
    },
  };
}

export function subscriptionDocPath(uid: string): string {
  return `users/${uid}/subscription/current`;
}

export function billingTransactionDocPath(uid: string, txId: string): string {
  return `users/${uid}/billingTransactions/${txId}`;
}

export function paymentEventDocPath(uid: string, eventKey: string): string {
  const safeDocId = eventKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return `users/${uid}/paymentEvents/${safeDocId}`;
}

export interface ProcessPaymentEventInput {
  uid: string;
  provider: VerifiedBillingProvider;
  event: SubscriptionLifecycleEventType;
  cycle: BillingCycle;
  eventKey: string;
  paymentReferenceId: string;
  orderReferenceId?: string;
  amountMinor: number;
  currency: string;
  mode: 'test' | 'live';
  signatureVerified: boolean;
  ownershipVerified: boolean;
  occurredAtIso?: string;
  nowMs?: number;
}

export interface ProcessPaymentEventResult {
  applied: boolean;
  duplicate: boolean;
  entitlementUpdated: boolean;
  eventKey: string;
  paths: {
    eventPath: string;
    transactionPath: string;
    subscriptionPath: string;
  };
  eventRecord: PaymentEventRecord | null;
  transaction: NormalizedBillingTransaction | null;
  entitlement: NormalizedEntitlementWritePayload | null;
}

/**
 * Executes a single atomic transaction that:
 * 1. Re-validates server-verified signature, ownership, UID, and INR plan amount.
 * 2. Checks `/users/{uid}/paymentEvents/{eventKey}` inside the transaction for
 *    durable cross-instance idempotency across multiple server replicas.
 * 3. Writes the immutable event record and normalized billing transaction.
 * 4. Updates `/users/{uid}/subscription/current` ONLY for authoritative state
 *    transitions (`payment.captured`, `subscription.charged`, `subscription.cancelled`,
 *    `subscription.halted`, `subscription.expired`, `refund.processed`).
 *    `payment.pending` and `payment.failed` NEVER activate or overwrite Premium.
 */
export async function processPaymentLifecycleTransaction(
  store: AtomicPaymentStore,
  input: ProcessPaymentEventInput,
): Promise<ProcessPaymentEventResult> {
  if (!input.signatureVerified) {
    throw new PaymentValidationError(
      'SIGNATURE_NOT_VERIFIED',
      'Payment or webhook signature must be verified on the server before persisting.',
      401,
    );
  }
  if (!input.ownershipVerified) {
    throw new PaymentValidationError(
      'OWNERSHIP_NOT_VERIFIED',
      'Payment ownership must match the target account before persisting.',
      403,
    );
  }
  if (!input.uid || !VALID_ID_RE.test(input.uid)) {
    throw new PaymentValidationError('INVALID_UID', 'A valid owner UID is required.', 400);
  }
  if (!input.eventKey || input.eventKey.trim().length < 3 || input.eventKey.length > 128) {
    throw new PaymentValidationError('INVALID_EVENT_KEY', 'A valid idempotency eventKey is required.', 400);
  }
  if (!input.paymentReferenceId || !input.paymentReferenceId.trim()) {
    throw new PaymentValidationError(
      'INVALID_PAYMENT_REFERENCE',
      'A valid provider payment reference ID is required.',
      400,
    );
  }
  if (!isValidBillingAmount(input.cycle, input.amountMinor, input.currency)) {
    throw new PaymentValidationError(
      'AMOUNT_MISMATCH',
      'Payment amount or currency does not match NOVA BILL MAKER INR Premium plans.',
      400,
    );
  }

  const nowMs = input.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const eventPath = paymentEventDocPath(input.uid, input.eventKey);
  const subPath = subscriptionDocPath(input.uid);

  const transactionPreview = buildBillingTransactionRecord(
    {
      uid: input.uid,
      provider: input.provider,
      cycle: input.cycle,
      paymentReferenceId: input.paymentReferenceId,
      orderReferenceId: input.orderReferenceId,
      amountMinor: input.amountMinor,
      currency: 'INR',
      mode: input.mode,
      paidAtIso: input.occurredAtIso || nowIso,
    },
    'pending',
  );
  const txPath = billingTransactionDocPath(input.uid, transactionPreview.id);

  if (!store.configured) {
    throw new PaymentWriterNotConfiguredError();
  }

  return store.runTransaction<ProcessPaymentEventResult>(async (tx) => {
    const existingEvent = await tx.get(eventPath);
    if (existingEvent) {
      return {
        applied: false,
        duplicate: true,
        entitlementUpdated: false,
        eventKey: input.eventKey,
        paths: { eventPath, transactionPath: txPath, subscriptionPath: subPath },
        eventRecord: null,
        transaction: null,
        entitlement: null,
      };
    }

    const existingSub = await tx.get(subPath);
    if (existingSub && existingSub.ownerId !== undefined && existingSub.ownerId !== input.uid) {
      throw new PaymentValidationError(
        'SUBSCRIPTION_OWNER_MISMATCH',
        'Existing subscription record belongs to a different account.',
        403,
      );
    }

    const lifecycle = applySubscriptionLifecycleEvent({
      uid: input.uid,
      provider: input.provider,
      event: input.event,
      cycle: input.cycle,
      eventKey: input.eventKey,
      current: existingSub
        ? {
            currentPeriodEnd:
              typeof existingSub.currentPeriodEnd === 'string'
                ? existingSub.currentPeriodEnd
                : undefined,
            productId:
              typeof existingSub.productId === 'string' ? existingSub.productId : undefined,
          }
        : null,
      occurredAtIso: input.occurredAtIso,
      nowMs,
    });

    const transaction = buildBillingTransactionRecord(
      {
        uid: input.uid,
        provider: input.provider,
        cycle: input.cycle,
        paymentReferenceId: input.paymentReferenceId,
        orderReferenceId: input.orderReferenceId,
        amountMinor: input.amountMinor,
        currency: 'INR',
        mode: input.mode,
        paidAtIso: input.occurredAtIso || nowIso,
      },
      lifecycle.transactionStatus,
    );

    const entitlementUpdated = lifecycle.entitlement !== null;
    const eventRecord: PaymentEventRecord = {
      eventKey: input.eventKey,
      ownerId: input.uid,
      provider: input.provider,
      event: input.event,
      paymentReferenceId: input.paymentReferenceId.slice(0, 128),
      orderReferenceId: (input.orderReferenceId || '').slice(0, 128),
      transactionId: transaction.id,
      cycle: input.cycle,
      amountMinor: input.amountMinor,
      currency: 'INR',
      mode: input.mode,
      signatureVerified: true,
      ownershipVerified: true,
      entitlementUpdated,
      processedAt: nowIso,
    };

    // Atomic writes: durable idempotency marker + transaction ledger + optional entitlement update.
    tx.create(eventPath, eventRecord as unknown as Record<string, unknown>);
    tx.set(txPath, transaction as unknown as Record<string, unknown>);
    if (lifecycle.entitlement) {
      tx.set(subPath, lifecycle.entitlement as unknown as Record<string, unknown>);
    }

    return {
      applied: true,
      duplicate: false,
      entitlementUpdated,
      eventKey: input.eventKey,
      paths: { eventPath, transactionPath: txPath, subscriptionPath: subPath },
      eventRecord,
      transaction,
      entitlement: lifecycle.entitlement,
    };
  });
}

/**
 * Helper to create an isolated in-memory atomic store for automated tests
 * and multi-instance concurrency verification. Supports optimistic rollback:
 * if any step inside `runTransaction` throws, zero staged writes are committed.
 */
export function createTransactionalMemoryStore(
  initialData: Map<string, Record<string, unknown>> = new Map(),
): {
  store: AtomicPaymentStore;
  data: Map<string, Record<string, unknown>>;
} {
  let queue: Promise<unknown> = Promise.resolve();

  const store: AtomicPaymentStore = {
    configured: true,
    storeKind: 'memory-atomic-test',
    runTransaction<T>(fn: (tx: AtomicPaymentTransactionContext) => Promise<T>): Promise<T> {
      const execute = async (): Promise<T> => {
        const stagedCreates = new Map<string, Record<string, unknown>>();
        const stagedSets = new Map<string, Record<string, unknown>>();

        const tx: AtomicPaymentTransactionContext = {
          async get(docPath: string): Promise<Record<string, unknown> | null> {
            const raw = initialData.get(docPath);
            return raw ? structuredClone(raw) : null;
          },
          create(docPath: string, docData: Record<string, unknown>): void {
            if (initialData.has(docPath) || stagedCreates.has(docPath)) {
              throw new Error(`ALREADY_EXISTS: ${docPath}`);
            }
            stagedCreates.set(docPath, structuredClone(docData));
          },
          set(docPath: string, docData: Record<string, unknown>): void {
            stagedSets.set(docPath, structuredClone(docData));
          },
        };

        const result = await fn(tx);
        // Commit only after transaction callback succeeds without error.
        for (const [k, v] of stagedCreates) {
          initialData.set(k, v);
        }
        for (const [k, v] of stagedSets) {
          initialData.set(k, v);
        }
        return result;
      };

      const next = queue.then(execute, execute);
      queue = next.catch(() => undefined);
      return next;
    },
  };

  return { store, data: initialData };
}
