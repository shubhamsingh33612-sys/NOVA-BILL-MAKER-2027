import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  INDIA_PREMIUM_PLANS,
  createRazorpayOrder,
  fetchRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpayConfig,
  getRazorpayServerSecrets,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  type BillingCycle,
  type PaymentMode,
} from './src/lib/razorpayServer.ts';
import {
  getStripeConfig,
  getStripePlanSummary,
  verifyStripeWebhookSignature,
} from './src/lib/stripeServer.ts';
import {
  IdempotencyGuard,
  applySubscriptionLifecycleEvent,
  buildBillingTransactionRecord,
  buildPaymentIdempotencyKey,
  buildWebhookIdempotencyKey,
  normalizeRazorpayLifecycleEvent,
  resolveCycleByAmount,
} from './src/lib/paymentVerification.ts';
import {
  PaymentValidationError,
  PaymentWriterNotConfiguredError,
  createUnconfiguredPaymentStore,
  processPaymentLifecycleTransaction,
  type AtomicPaymentStore,
} from './src/lib/paymentTransactionWriter.ts';

// Process-scoped fast-path deduplication cache. Durable cross-instance idempotency
// is enforced inside AtomicPaymentStore transactions via /users/{uid}/paymentEvents/{eventKey}.
const paymentIdempotencyGuard = new IdempotencyGuard();
const defaultPaymentStore: AtomicPaymentStore = createUnconfiguredPaymentStore();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
const rootConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const resolvedConfigPath = fs.existsSync(configPath) ? configPath : rootConfigPath;
const firebaseConfig: FirebaseAppletConfig = JSON.parse(
  fs.readFileSync(resolvedConfigPath, 'utf8'),
);

if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  throw new Error('Invalid Firebase projectId in firebase-applet-config.json');
}

// Per admin-sdk guidelines: verifyIdToken(token) requires no IAM and only needs projectId.
const adminApp = getApps().length > 0
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

type EntitlementStatus = 'active' | 'expired' | 'cancelled';
type AppEdition = 'free' | 'premium';
type BillingProvider = 'none' | 'google_play' | 'stripe' | 'razorpay';

interface AuthoritativeEntitlement {
  ownerId: string;
  edition: AppEdition;
  status: EntitlementStatus;
  isPremium: boolean;
  hasHadSubscription: boolean;
  provider: BillingProvider;
  productId: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  verifiedAt: string;
  billingConfigured: boolean;
  paymentMode: PaymentMode;
  availableProviders: {
    razorpay: boolean;
    googlePlay: boolean;
    stripe: boolean;
  };
  source: 'server';
}

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authIdToken?: string;
  rawBody?: Buffer;
}

function getBillingConfigFlags() {
  const razorpayConfig = getRazorpayConfig();
  const stripeConfig = getStripeConfig();
  const googlePlay = Boolean(
    process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim() &&
      process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON?.trim(),
  );
  return {
    razorpay: razorpayConfig.configured,
    razorpayConfig,
    stripe: stripeConfig.configured,
    stripeConfig,
    paymentMode: razorpayConfig.configured ? razorpayConfig.mode : stripeConfig.mode,
    googlePlay,
    billingConfigured: razorpayConfig.configured || googlePlay || stripeConfig.configured,
  };
}

function firestoreDocUrl(docPath: string): string {
  const safePath = docPath.replace(/^\/+/, '');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId,
  )}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/${safePath}`;
}

function unwrapFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('mapValue' in val) {
    const fields = ((val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields) ?? {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = unwrapFirestoreValue(v);
    }
    return out;
  }
  if ('arrayValue' in val) {
    const values = ((val.arrayValue as { values?: Record<string, unknown>[] })?.values) ?? [];
    return values.map((entry) => unwrapFirestoreValue(entry));
  }
  return undefined;
}

function unwrapFirestoreDoc(doc: { fields?: Record<string, Record<string, unknown>> }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = unwrapFirestoreValue(v);
  }
  return out;
}

async function fetchUserSubscriptionDoc(
  uid: string,
  idToken: string,
): Promise<Record<string, unknown> | null> {
  const url = firestoreDocUrl(`users/${uid}/subscription/current`);
  const resp = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  if (resp.status === 404) return null;
  if (resp.status === 403) return null;
  if (!resp.ok) {
    throw new Error(`Unable to verify subscription state (HTTP ${resp.status})`);
  }
  const json = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
  return unwrapFirestoreDoc(json);
}

function evaluateEntitlement(
  uid: string,
  rawDoc: Record<string, unknown> | null,
  nowMs: number = Date.now(),
): AuthoritativeEntitlement {
  const flags = getBillingConfigFlags();
  const verifiedAt = new Date(nowMs).toISOString();

  if (!rawDoc || rawDoc.ownerId !== uid) {
    return {
      ownerId: uid,
      edition: 'free',
      status: 'expired',
      isPremium: false,
      hasHadSubscription: false,
      provider: 'none',
      productId: '',
      currentPeriodEnd: '',
      cancelAtPeriodEnd: false,
      verifiedAt,
      billingConfigured: flags.billingConfigured,
      paymentMode: flags.paymentMode,
      availableProviders: {
        razorpay: flags.razorpay,
        googlePlay: flags.googlePlay,
        stripe: flags.stripe,
      },
      source: 'server',
    };
  }

  const rawStatus = String(rawDoc.status || 'expired');
  const rawEdition = String(rawDoc.edition || 'free');
  const provider: BillingProvider =
    rawDoc.provider === 'google_play' || rawDoc.provider === 'stripe' || rawDoc.provider === 'razorpay'
      ? rawDoc.provider
      : 'none';
  const productId = typeof rawDoc.productId === 'string' ? rawDoc.productId.slice(0, 128) : '';
  const cancelAtPeriodEnd = rawDoc.cancelAtPeriodEnd === true;
  const rawExpiry =
    (typeof rawDoc.expiresAtTimestamp === 'string' && rawDoc.expiresAtTimestamp) ||
    (typeof rawDoc.currentPeriodEnd === 'string' && rawDoc.currentPeriodEnd) ||
    '';
  const expiryMs = rawExpiry ? Date.parse(rawExpiry) : NaN;
  const hasFutureExpiry = Number.isFinite(expiryMs) && expiryMs > nowMs;

  let status: EntitlementStatus = 'expired';
  let isPremium = false;

  if (rawStatus === 'active' && rawEdition === 'premium' && hasFutureExpiry) {
    status = 'active';
    isPremium = true;
  } else if (rawStatus === 'cancelled') {
    status = 'cancelled';
    isPremium = rawEdition === 'premium' && cancelAtPeriodEnd && hasFutureExpiry;
  } else {
    status = 'expired';
    isPremium = false;
  }

  return {
    ownerId: uid,
    edition: isPremium ? 'premium' : 'free',
    status,
    isPremium,
    hasHadSubscription: true,
    provider,
    productId,
    currentPeriodEnd: rawExpiry,
    cancelAtPeriodEnd,
    verifiedAt,
    billingConfigured: flags.billingConfigured,
    paymentMode: flags.paymentMode,
    availableProviders: {
      razorpay: flags.razorpay,
      googlePlay: flags.googlePlay,
      stripe: flags.stripe,
    },
    source: 'server',
  };
}

async function requireVerifiedUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.', code: 'AUTH_REQUIRED' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing Firebase ID token.', code: 'AUTH_REQUIRED' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid || !VALID_ID_RE.test(decoded.uid)) {
      res.status(403).json({ error: 'Invalid account identifier.', code: 'INVALID_UID' });
      return;
    }
    if (decoded.email_verified !== true) {
      res.status(403).json({
        error: 'Verified email address required for account authorization.',
        code: 'EMAIL_NOT_VERIFIED',
      });
      return;
    }
    req.authUid = decoded.uid;
    req.authEmail = decoded.email ?? '';
    req.authIdToken = token;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.', code: 'INVALID_TOKEN' });
  }
}

async function resolveEntitlement(req: AuthenticatedRequest): Promise<AuthoritativeEntitlement> {
  const rawDoc = await fetchUserSubscriptionDoc(req.authUid!, req.authIdToken!);
  return evaluateEntitlement(req.authUid!, rawDoc);
}

async function fetchUserInvoices(
  uid: string,
  idToken: string,
): Promise<Record<string, unknown>[]> {
  const url = `${firestoreDocUrl(`users/${uid}/invoices`)}?pageSize=250`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!resp.ok) {
    throw new Error(`Unable to fetch invoices for analytics (HTTP ${resp.status})`);
  }
  const json = (await resp.json()) as {
    documents?: Array<{ fields?: Record<string, Record<string, unknown>> }>;
  };
  return (json.documents ?? []).map((doc) => unwrapFirestoreDoc(doc));
}

function roundMoney(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

const PREMIUM_FEATURES = new Set([
  'premium_templates',
  'advanced_analytics',
  'cloud_backup',
  'multi_device_sync',
  'priority_support',
]);

const PLAN_CATALOG = {
  currency: 'INR',
  editions: [
    {
      id: 'free',
      name: 'Free Edition',
      tagline: 'Core invoicing and offline billing for everyday operations',
      monthlyPrice: 0,
      yearlyPrice: 0,
      displayPricing: {
        monthly: '₹0/forever',
        yearly: '₹0/forever',
      },
      features: [
        'Invoice creation, editing & automatic numbering',
        'Customer management & billing history',
        'Product & service catalog',
        '3 PDF invoice templates (Modern, Classic, Minimal)',
        'Basic sales & pending payment reports',
        'Local JSON backup & restore',
      ],
    },
    {
      id: 'premium',
      name: 'Premium Edition',
      tagline: 'Executive branding, analytics, cloud backup & priority care',
      monthlyPrice: INDIA_PREMIUM_PLANS.monthly.amountInr,
      yearlyPrice: INDIA_PREMIUM_PLANS.yearly.amountInr,
      monthlyAmountPaise: INDIA_PREMIUM_PLANS.monthly.amountPaise,
      yearlyAmountPaise: INDIA_PREMIUM_PLANS.yearly.amountPaise,
      displayPricing: {
        monthly: INDIA_PREMIUM_PLANS.monthly.displayPrice,
        yearly: INDIA_PREMIUM_PLANS.yearly.displayPrice,
      },
      productIds: {
        monthly: INDIA_PREMIUM_PLANS.monthly.productId,
        yearly: INDIA_PREMIUM_PLANS.yearly.productId,
      },
      features: [
        'Everything in Free Edition',
        '3 Premium PDF templates (Executive Suite, Aura Fusion, Corporate Ledger)',
        'Server-computed advanced reports & aging analytics',
        'Secure cloud backup snapshots with SHA-256 verification',
        'Multi-device access & sync manifest',
        'Priority support ticket queue',
      ],
    },
  ],
};

function createApp(paymentStore: AtomicPaymentStore = defaultPaymentStore) {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        // Retain exact raw bytes so Razorpay webhook HMAC-SHA256 verification matches the sender payload.
        (req as AuthenticatedRequest).rawBody = Buffer.from(buf);
      },
    }),
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'nova-bill-maker-api', time: new Date().toISOString() });
  });

  app.get('/api/subscription/plans', (_req, res) => {
    const flags = getBillingConfigFlags();
    res.json({
      ...PLAN_CATALOG,
      billingConfigured: flags.billingConfigured,
      environment: flags.razorpayConfig.environment,
      paymentMode: flags.paymentMode,
      razorpayConfigured: flags.razorpayConfig.configured,
      webhookConfigured: flags.razorpayConfig.webhookConfigured,
      liveCheckoutAllowed: flags.razorpayConfig.liveCheckoutAllowed,
      liveGateLocked: flags.razorpayConfig.liveGateLocked,
      liveGateReason: flags.razorpayConfig.liveGateReason,
      keyMismatchError: flags.razorpayConfig.keyMismatchError,
      availableProviders: {
        razorpay: flags.razorpay,
        googlePlay: flags.googlePlay,
        stripe: flags.stripe,
      },
    });
  });

  // Public non-secret readiness check for Razorpay India (primary provider).
  app.get('/api/subscription/razorpay/config', (_req, res) => {
    const rzp = getRazorpayConfig();
    res.json({
      provider: 'razorpay',
      environment: rzp.environment,
      configured: rzp.configured,
      webhookConfigured: rzp.webhookConfigured,
      mode: rzp.mode,
      currency: 'INR',
      merchantKycVerified: rzp.merchantKycVerified,
      livePaymentsEnabled: rzp.livePaymentsEnabled,
      liveCheckoutAllowed: rzp.liveCheckoutAllowed,
      liveGateLocked: rzp.liveGateLocked,
      liveGateReason: rzp.liveGateReason,
      plans: INDIA_PREMIUM_PLANS,
      keyMismatchError: rzp.keyMismatchError,
    });
  });

  // Public non-secret readiness check for optional Stripe international billing.
  app.get('/api/subscription/stripe/config', (_req, res) => {
    const stripe = getStripeConfig();
    res.json({
      provider: 'stripe',
      configured: stripe.configured,
      webhookConfigured: stripe.webhookConfigured,
      mode: stripe.mode,
      currency: stripe.currency,
      plans: {
        monthly: getStripePlanSummary('monthly'),
        yearly: getStripePlanSummary('yearly'),
      },
      keyMismatchError: stripe.keyMismatchError,
    });
  });

  // Read-only verified billing transaction history scoped to the signed-in user.
  // Returns an empty list gracefully when no verified transactions exist yet or before rules are enabled.
  app.get('/api/subscription/transactions', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    try {
      const url = `${firestoreDocUrl(`users/${req.authUid!}/billingTransactions`)}?pageSize=50`;
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${req.authIdToken!}` },
      });
      if (resp.status === 404 || resp.status === 403) {
        res.json({ transactions: [], available: false });
        return;
      }
      if (!resp.ok) {
        res.status(502).json({
          transactions: [],
          available: false,
          code: 'TRANSACTIONS_FETCH_FAILED',
          error: `Unable to read transaction history (HTTP ${resp.status}).`,
        });
        return;
      }
      const json = (await resp.json()) as {
        documents?: Array<{ fields?: Record<string, Record<string, unknown>> }>;
      };
      const transactions = (json.documents ?? [])
        .map((doc) => unwrapFirestoreDoc(doc))
        .filter((tx) => tx.ownerId === req.authUid)
        .map((tx) => ({
          id: String(tx.id || ''),
          ownerId: String(tx.ownerId || req.authUid),
          provider:
            tx.provider === 'razorpay' || tx.provider === 'stripe' || tx.provider === 'google_play'
              ? tx.provider
              : 'razorpay',
          productId: String(tx.productId || ''),
          cycle: tx.cycle === 'yearly' ? 'yearly' : 'monthly',
          referenceId: String(tx.referenceId || ''),
          orderId: String(tx.orderId || ''),
          amountInr: Number(tx.amountInr) || 0,
          amountMinor: Number(tx.amountMinor) || 0,
          currency: 'INR',
          status:
            tx.status === 'verified' ||
            tx.status === 'pending' ||
            tx.status === 'failed' ||
            tx.status === 'refunded'
              ? tx.status
              : 'verified',
          mode: tx.mode === 'live' ? 'live' : 'test',
          createdAt: String(tx.createdAt || ''),
        }))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

      res.json({ transactions, available: true });
    } catch {
      res.json({ transactions: [], available: false });
    }
  });

  app.post('/api/subscription/razorpay/create-order', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    const rawCycle = req.body?.cycle;
    if (rawCycle !== 'monthly' && rawCycle !== 'yearly') {
      res.status(400).json({
        code: 'INVALID_BILLING_CYCLE',
        error: 'Billing cycle must be either "monthly" or "yearly".',
      });
      return;
    }
    const cycle: BillingCycle = rawCycle;
    const plan = INDIA_PREMIUM_PLANS[cycle];
    const rzp = getRazorpayConfig();

    // Explicit production safety gate: never open live checkout until an authorized
    // adult merchant account holder verifies KYC and enables live payments.
    if (rzp.environment === 'production' && !rzp.liveCheckoutAllowed) {
      res.status(403).json({
        code: 'LIVE_CHECKOUT_LOCKED',
        environment: rzp.environment,
        liveGateLocked: true,
        error:
          rzp.liveGateReason ||
          'Live checkout is locked until merchant verification and production configuration are completed.',
      });
      return;
    }

    if (rzp.keyMismatchError) {
      res.status(400).json({
        code: 'KEY_MODE_MISMATCH',
        environment: rzp.environment,
        error: rzp.keyMismatchError,
      });
      return;
    }

    if (!rzp.configured) {
      res.status(503).json({
        code: 'RAZORPAY_NOT_CONFIGURED',
        environment: rzp.environment,
        mode: rzp.mode,
        error:
          'Razorpay India sandbox checkout is ready for deployment. No charge was made and Premium remains on the Free Edition.',
      });
      return;
    }

    const secrets = getRazorpayServerSecrets();
    const requestIdempotencyKey =
      typeof req.headers['idempotency-key'] === 'string' && req.headers['idempotency-key'].trim()
        ? req.headers['idempotency-key'].trim().slice(0, 64)
        : undefined;

    try {
      const order = await createRazorpayOrder({
        keyId: secrets.keyId,
        keySecret: secrets.keySecret,
        plan,
        uid: req.authUid!,
        email: req.authEmail ?? '',
        idempotencyKey: requestIdempotencyKey,
      });
      res.json({
        orderId: order.id,
        amount: order.amount,
        currency: 'INR',
        keyId: rzp.keyId,
        environment: rzp.environment,
        mode: rzp.mode,
        plan,
        prefill: {
          email: req.authEmail ?? '',
        },
      });
    } catch (err) {
      res.status(502).json({
        code: 'RAZORPAY_ORDER_FAILED',
        error: err instanceof Error ? err.message : 'Unable to create Razorpay order.',
      });
    }
  });

  app.post('/api/subscription/razorpay/verify-payment', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    const orderId = typeof req.body?.razorpay_order_id === 'string' ? req.body.razorpay_order_id.trim() : '';
    const paymentId = typeof req.body?.razorpay_payment_id === 'string' ? req.body.razorpay_payment_id.trim() : '';
    const signature = typeof req.body?.razorpay_signature === 'string' ? req.body.razorpay_signature.trim() : '';

    if (!orderId || !paymentId || !signature) {
      res.status(400).json({
        code: 'INVALID_PAYMENT_PAYLOAD',
        error: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
      });
      return;
    }

    const rzp = getRazorpayConfig();
    if (rzp.environment === 'production' && !rzp.liveCheckoutAllowed) {
      res.status(403).json({
        code: 'LIVE_CHECKOUT_LOCKED',
        liveGateLocked: true,
        error: rzp.liveGateReason || 'Live payment processing is locked pending merchant verification.',
      });
      return;
    }
    if (rzp.keyMismatchError) {
      res.status(400).json({ code: 'KEY_MODE_MISMATCH', error: rzp.keyMismatchError });
      return;
    }
    if (!rzp.configured) {
      res.status(503).json({
        code: 'RAZORPAY_NOT_CONFIGURED',
        error: 'Razorpay credentials are not configured. Payment cannot be verified.',
      });
      return;
    }

    // Duplicate-payment protection before making external provider calls.
    const paymentKey = buildPaymentIdempotencyKey('razorpay', paymentId);
    if (paymentIdempotencyGuard.has(paymentKey)) {
      res.status(409).json({
        code: 'DUPLICATE_PAYMENT',
        duplicate: true,
        paymentId,
        error: 'This payment reference has already been processed.',
      });
      return;
    }

    const secrets = getRazorpayServerSecrets();
    const signatureValid = verifyRazorpayPaymentSignature(
      orderId,
      paymentId,
      signature,
      secrets.keySecret,
    );
    if (!signatureValid) {
      res.status(400).json({
        code: 'INVALID_SIGNATURE',
        error: 'Razorpay payment signature verification failed. Premium was not activated.',
      });
      return;
    }

    try {
      const [order, payment] = await Promise.all([
        fetchRazorpayOrder({ keyId: secrets.keyId, keySecret: secrets.keySecret, orderId }),
        fetchRazorpayPayment({ keyId: secrets.keyId, keySecret: secrets.keySecret, paymentId }),
      ]);

      const matchedCycle = resolveCycleByAmount(order.amount, order.currency);
      if (!matchedCycle) {
        res.status(400).json({
          code: 'ORDER_AMOUNT_MISMATCH',
          error: 'Verified order amount or currency does not match NOVA BILL MAKER INR Premium plans.',
        });
        return;
      }

      if (order.notes?.ownerId !== req.authUid) {
        res.status(403).json({
          code: 'ORDER_OWNER_MISMATCH',
          error: 'This Razorpay order does not belong to the signed-in account.',
        });
        return;
      }

      if (payment.order_id !== orderId || payment.amount !== order.amount || payment.currency !== 'INR') {
        res.status(400).json({
          code: 'PAYMENT_ORDER_MISMATCH',
          error: 'Payment receipt does not match the verified Razorpay order.',
        });
        return;
      }

      if (payment.status !== 'captured') {
        res.status(400).json({
          code: 'PAYMENT_NOT_CAPTURED',
          paymentStatus: payment.status,
          error: `Payment status is "${payment.status}". Premium activates only after captured payment.`,
        });
        return;
      }

      const eventKey = paymentKey;
      const lifecycle = applySubscriptionLifecycleEvent({
        uid: req.authUid!,
        provider: 'razorpay',
        event: 'payment.captured',
        cycle: matchedCycle,
        eventKey,
      });

      const transactionPreview = buildBillingTransactionRecord(
        {
          uid: req.authUid!,
          provider: 'razorpay',
          cycle: matchedCycle,
          paymentReferenceId: paymentId,
          orderReferenceId: orderId,
          amountMinor: order.amount,
          currency: 'INR',
          mode: rzp.mode === 'live' ? 'live' : 'test',
          paidAtIso: new Date().toISOString(),
        },
        lifecycle.transactionStatus,
      );

      try {
        const result = await processPaymentLifecycleTransaction(paymentStore, {
          uid: req.authUid!,
          provider: 'razorpay',
          event: 'payment.captured',
          cycle: matchedCycle,
          eventKey,
          paymentReferenceId: paymentId,
          orderReferenceId: orderId,
          amountMinor: order.amount,
          currency: order.currency,
          mode: rzp.mode === 'live' ? 'live' : 'test',
          signatureVerified: true,
          ownershipVerified: true,
        });

        paymentIdempotencyGuard.recordOnce(eventKey);

        if (result.duplicate) {
          res.status(409).json({
            code: 'DUPLICATE_PAYMENT',
            duplicate: true,
            paymentId,
            idempotencyKey: eventKey,
            error: 'This payment reference has already been processed.',
          });
          return;
        }

        res.status(200).json({
          ok: true,
          code: 'PAYMENT_VERIFIED_AND_COMMITTED',
          signatureVerified: true,
          orderVerified: true,
          paymentCaptured: true,
          idempotencyKey: eventKey,
          environment: rzp.environment,
          mode: rzp.mode,
          entitlement: result.entitlement,
          transaction: result.transaction,
        });
      } catch (writerErr) {
        if (writerErr instanceof PaymentWriterNotConfiguredError) {
          // Starter Tier constraint: verifyIdToken needs no IAM, while writing /users/{uid}/subscription/current,
          // /users/{uid}/billingTransactions/{txId}, and /users/{uid}/paymentEvents/{eventKey} requires a
          // privileged server-side IAM Firestore writer because client rules deny all client writes.
          res.status(501).json({
            code: 'ENTITLEMENT_WRITER_REQUIRED',
            signatureVerified: true,
            orderVerified: true,
            paymentCaptured: true,
            idempotencyKey: eventKey,
            environment: rzp.environment,
            mode: rzp.mode,
            orderId,
            paymentId,
            amountPaise: order.amount,
            currency: order.currency,
            entitlementPreview: lifecycle.entitlement,
            transactionPreview,
            error: `Payment signature, order, and capture status (${rzp.mode} mode) verified cleanly, but Premium was not activated yet because this server environment does not have a privileged IAM Firestore writer to commit /users/${req.authUid}/subscription/current.`,
          });
          return;
        }
        if (writerErr instanceof PaymentValidationError) {
          res.status(writerErr.httpStatus).json({
            code: writerErr.code,
            error: writerErr.message,
          });
          return;
        }
        throw writerErr;
      }
    } catch (err) {
      res.status(502).json({
        code: 'ORDER_VERIFICATION_FAILED',
        error: err instanceof Error ? err.message : 'Unable to verify payment with Razorpay.',
      });
    }
  });

  app.post('/api/subscription/razorpay/webhook', async (req: AuthenticatedRequest, res) => {
    const rzp = getRazorpayConfig();
    const secrets = getRazorpayServerSecrets();
    if (!secrets.webhookSecret) {
      res.status(503).json({
        code: 'WEBHOOK_NOT_CONFIGURED',
        environment: rzp.environment,
        error: 'Razorpay webhook endpoint is ready for deployment.',
      });
      return;
    }

    const signatureHeader = req.headers['x-razorpay-signature'];
    const signature = typeof signatureHeader === 'string' ? signatureHeader.trim() : '';
    const rawBody = req.rawBody;

    if (!rawBody || !signature || !verifyRazorpayWebhookSignature(rawBody, signature, secrets.webhookSecret)) {
      res.status(401).json({
        code: 'INVALID_WEBHOOK_SIGNATURE',
        error: 'Invalid or missing Razorpay webhook signature.',
      });
      return;
    }

    const eventIdHeader = req.headers['x-razorpay-event-id'];
    const eventId = typeof eventIdHeader === 'string' ? eventIdHeader.trim() : undefined;
    const eventKey = buildWebhookIdempotencyKey('razorpay', eventId, rawBody);

    if (paymentIdempotencyGuard.has(eventKey)) {
      res.status(200).json({
        ok: true,
        duplicate: true,
        eventKey,
      });
      return;
    }

    const eventName = typeof req.body?.event === 'string' ? req.body.event : 'unknown';
    const lifecycleEvent = normalizeRazorpayLifecycleEvent(eventName);

    if (!lifecycleEvent) {
      paymentIdempotencyGuard.recordOnce(eventKey);
      res.status(200).json({
        ok: true,
        ignored: true,
        event: eventName,
        eventKey,
      });
      return;
    }

    // Never fulfill live events while merchant verification / live gate is locked.
    if (rzp.environment === 'production' && !rzp.liveCheckoutAllowed) {
      res.status(403).json({
        code: 'LIVE_CHECKOUT_LOCKED',
        event: eventName,
        lifecycleEvent,
        eventKey,
        error: rzp.liveGateReason || 'Live payment events are locked pending merchant verification.',
      });
      return;
    }

    const paymentEntity = req.body?.payload?.payment?.entity;
    const refundEntity = req.body?.payload?.refund?.entity;
    const subscriptionEntity = req.body?.payload?.subscription?.entity;

    const amountMinor = Number(
      paymentEntity?.amount ??
        refundEntity?.amount ??
        INDIA_PREMIUM_PLANS.monthly.amountPaise,
    );
    const currency = String(
      paymentEntity?.currency ??
        refundEntity?.currency ??
        'INR',
    );
    const cycle = resolveCycleByAmount(amountMinor, currency);
    const ownerIdRaw = String(
      paymentEntity?.notes?.ownerId ??
        subscriptionEntity?.notes?.ownerId ??
        '',
    ).trim();
    const paymentRef = String(
      paymentEntity?.id ??
        refundEntity?.payment_id ??
        refundEntity?.id ??
        subscriptionEntity?.id ??
        eventKey,
    ).trim();
    const orderRef = String(paymentEntity?.order_id ?? '').trim();

    if (!cycle) {
      res.status(400).json({
        code: 'ORDER_AMOUNT_MISMATCH',
        event: eventName,
        lifecycleEvent,
        eventKey,
        error: 'Webhook amount or currency does not match NOVA BILL MAKER INR Premium plans.',
      });
      return;
    }

    if (!VALID_ID_RE.test(ownerIdRaw)) {
      res.status(400).json({
        code: 'OWNER_NOT_IDENTIFIED',
        event: eventName,
        lifecycleEvent,
        eventKey,
        error: 'Webhook payload does not identify a valid workspace owner.',
      });
      return;
    }

    try {
      const result = await processPaymentLifecycleTransaction(paymentStore, {
        uid: ownerIdRaw,
        provider: 'razorpay',
        event: lifecycleEvent,
        cycle,
        eventKey,
        paymentReferenceId: paymentRef,
        orderReferenceId: orderRef,
        amountMinor,
        currency,
        mode: rzp.mode === 'live' ? 'live' : 'test',
        signatureVerified: true,
        ownershipVerified: true,
      });

      paymentIdempotencyGuard.recordOnce(eventKey);

      if (result.duplicate) {
        res.status(200).json({
          ok: true,
          duplicate: true,
          eventKey,
        });
        return;
      }

      res.status(200).json({
        ok: true,
        applied: result.applied,
        entitlementUpdated: result.entitlementUpdated,
        event: eventName,
        lifecycleEvent,
        eventKey,
      });
    } catch (writerErr) {
      if (writerErr instanceof PaymentWriterNotConfiguredError) {
        res.status(501).json({
          code: 'ENTITLEMENT_WRITER_REQUIRED',
          signatureVerified: true,
          environment: rzp.environment,
          event: eventName,
          lifecycleEvent,
          cycle,
          eventKey,
          ownerIdentified: true,
          error:
            'Razorpay webhook signature verified against raw request bytes. Connect a privileged server-side IAM Firestore transaction writer to persist durable payment event, billing transaction, and subscription lifecycle updates.',
        });
        return;
      }
      if (writerErr instanceof PaymentValidationError) {
        res.status(writerErr.httpStatus).json({
          code: writerErr.code,
          error: writerErr.message,
        });
        return;
      }
      res.status(500).json({
        code: 'WEBHOOK_PROCESSING_FAILED',
        error: writerErr instanceof Error ? writerErr.message : 'Unable to process webhook event.',
      });
    }
  });

  app.get('/api/subscription/status', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    try {
      const entitlement = await resolveEntitlement(req);
      res.json(entitlement);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Subscription verification failed.',
        code: 'ENTITLEMENT_CHECK_FAILED',
      });
    }
  });

  app.post('/api/premium/authorize', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    const feature = String(req.body?.feature || '');
    if (!PREMIUM_FEATURES.has(feature)) {
      res.status(400).json({ error: 'Unknown feature identifier.', code: 'INVALID_FEATURE' });
      return;
    }
    try {
      const entitlement = await resolveEntitlement(req);
      if (!entitlement.isPremium) {
        res.status(403).json({
          authorized: false,
          feature,
          code: 'PREMIUM_REQUIRED',
          upgradeRequired: true,
          message:
            entitlement.status === 'cancelled'
              ? 'Your cancelled Premium subscription has ended. Renew to unlock this feature.'
              : entitlement.hasHadSubscription
                ? 'Your Premium subscription has expired. Your existing records stay safe and accessible.'
                : 'Upgrade to NOVA BILL MAKER Premium to access this feature.',
          entitlement,
        });
        return;
      }
      res.json({ authorized: true, feature, entitlement });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Authorization check failed.',
        code: 'ENTITLEMENT_CHECK_FAILED',
      });
    }
  });

  app.post('/api/premium/analytics', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    try {
      const entitlement = await resolveEntitlement(req);
      if (!entitlement.isPremium) {
        res.status(403).json({
          code: 'PREMIUM_REQUIRED',
          upgradeRequired: true,
          error: 'Advanced reports and analytics require an active Premium subscription.',
          entitlement,
        });
        return;
      }

      const yearFilter = String(req.body?.year || '');
      const validYear = /^\d{4}$/.test(yearFilter) ? yearFilter : '';
      const allInvoices = await fetchUserInvoices(req.authUid!, req.authIdToken!);
      const filtered = validYear
        ? allInvoices.filter((inv) => String(inv.issueDate || '').startsWith(validYear))
        : allInvoices;

      const today = new Date();
      const todayMs = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());

      const aging = {
        current: { count: 0, amount: 0 },
        days1to30: { count: 0, amount: 0 },
        days31to60: { count: 0, amount: 0 },
        days61to90: { count: 0, amount: 0 },
        days90plus: { count: 0, amount: 0 },
      };

      const customerTotals = new Map<string, { name: string; totalBilled: number; totalPaid: number; invoices: number }>();
      const taxBreakdown = new Map<string, { label: string; rate: number; taxableAmount: number; taxAmount: number }>();
      let grossBilled = 0;
      let totalCollected = 0;
      let activeInvoiceCount = 0;
      let paidInvoiceCount = 0;
      let totalDiscounted = 0;

      for (const inv of filtered) {
        const status = String(inv.status || 'draft');
        if (status === 'cancelled' || status === 'draft') continue;
        const total = Number(inv.total) || 0;
        const amountPaid = status === 'paid' ? total : Math.min(total, Number(inv.amountPaid) || 0);
        const balance = Math.max(0, roundMoney(total - amountPaid));
        const discount = Number(inv.discountAmount) || 0;
        const taxAmount = Number(inv.taxAmount) || 0;
        const taxRate = Number(inv.taxRate) || 0;
        const taxLabel = String(inv.taxLabel || 'TAX');
        const customerName = String(inv.customerName || 'Walk-in');
        const customerKey = String(inv.customerId || customerName);

        grossBilled = roundMoney(grossBilled + total);
        totalCollected = roundMoney(totalCollected + amountPaid);
        totalDiscounted = roundMoney(totalDiscounted + discount);
        activeInvoiceCount += 1;
        if (status === 'paid' || balance <= 0.01) paidInvoiceCount += 1;

        const existingCust = customerTotals.get(customerKey) ?? {
          name: customerName,
          totalBilled: 0,
          totalPaid: 0,
          invoices: 0,
        };
        existingCust.totalBilled = roundMoney(existingCust.totalBilled + total);
        existingCust.totalPaid = roundMoney(existingCust.totalPaid + amountPaid);
        existingCust.invoices += 1;
        customerTotals.set(customerKey, existingCust);

        const taxKey = `${taxLabel}_${taxRate}`;
        const existingTax = taxBreakdown.get(taxKey) ?? {
          label: taxLabel,
          rate: taxRate,
          taxableAmount: 0,
          taxAmount: 0,
        };
        existingTax.taxableAmount = roundMoney(
          existingTax.taxableAmount + Math.max(0, (Number(inv.subtotal) || 0) - discount),
        );
        existingTax.taxAmount = roundMoney(existingTax.taxAmount + taxAmount);
        taxBreakdown.set(taxKey, existingTax);

        if (balance > 0.01) {
          const dueStr = String(inv.dueDate || '');
          const dueMs = /^\d{4}-\d{2}-\d{2}$/.test(dueStr) ? Date.parse(`${dueStr}T00:00:00Z`) : todayMs;
          const daysPastDue = Math.floor((todayMs - dueMs) / 86_400_000);
          if (daysPastDue <= 0) {
            aging.current.count += 1;
            aging.current.amount = roundMoney(aging.current.amount + balance);
          } else if (daysPastDue <= 30) {
            aging.days1to30.count += 1;
            aging.days1to30.amount = roundMoney(aging.days1to30.amount + balance);
          } else if (daysPastDue <= 60) {
            aging.days31to60.count += 1;
            aging.days31to60.amount = roundMoney(aging.days31to60.amount + balance);
          } else if (daysPastDue <= 90) {
            aging.days61to90.count += 1;
            aging.days61to90.amount = roundMoney(aging.days61to90.amount + balance);
          } else {
            aging.days90plus.count += 1;
            aging.days90plus.amount = roundMoney(aging.days90plus.amount + balance);
          }
        }
      }

      const collectionRate = grossBilled > 0 ? roundMoney((totalCollected / grossBilled) * 100) : 0;
      const averageInvoiceValue = activeInvoiceCount > 0 ? roundMoney(grossBilled / activeInvoiceCount) : 0;
      const topCustomers = Array.from(customerTotals.values())
        .sort((a, b) => b.totalBilled - a.totalBilled)
        .slice(0, 8)
        .map((c) => ({
          ...c,
          revenueSharePct: grossBilled > 0 ? roundMoney((c.totalBilled / grossBilled) * 100) : 0,
        }));

      res.json({
        generatedAt: new Date().toISOString(),
        year: validYear || 'all',
        summary: {
          activeInvoiceCount,
          paidInvoiceCount,
          grossBilled,
          totalCollected,
          outstanding: roundMoney(Math.max(0, grossBilled - totalCollected)),
          totalDiscounted,
          collectionRate,
          averageInvoiceValue,
        },
        aging,
        topCustomers,
        taxBreakdown: Array.from(taxBreakdown.values()).sort((a, b) => b.taxAmount - a.taxAmount),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to compute analytics.',
        code: 'ANALYTICS_FAILED',
      });
    }
  });

  app.post('/api/premium/cloud-backup/prepare', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    try {
      const entitlement = await resolveEntitlement(req);
      if (!entitlement.isPremium) {
        res.status(403).json({
          code: 'PREMIUM_REQUIRED',
          upgradeRequired: true,
          error: 'Cloud backup and multi-device sync require an active Premium subscription.',
          entitlement,
        });
        return;
      }

      const rawJson = typeof req.body?.payloadJson === 'string' ? req.body.payloadJson : '';
      const payloadSizeBytes = Buffer.byteLength(rawJson, 'utf8');
      if (payloadSizeBytes < 2 || payloadSizeBytes > 700_000) {
        res.status(400).json({
          error: 'Backup snapshot must be valid JSON and at most 700 KB.',
          code: 'INVALID_BACKUP_SIZE',
        });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson) as Record<string, unknown>;
      } catch {
        res.status(400).json({ error: 'Backup payload is not valid JSON.', code: 'INVALID_JSON' });
        return;
      }
      if (parsed.app !== 'NOVA BILL MAKER') {
        res.status(400).json({ error: 'Unrecognized backup payload.', code: 'INVALID_BACKUP_APP' });
        return;
      }

      const checksumSha256 = crypto.createHash('sha256').update(rawJson, 'utf8').digest('hex');
      res.json({
        authorized: true,
        checksumSha256,
        payloadSizeBytes,
        verifiedAt: new Date().toISOString(),
        customersCount: Array.isArray(parsed.customers) ? parsed.customers.length : 0,
        productsCount: Array.isArray(parsed.products) ? parsed.products.length : 0,
        invoicesCount: Array.isArray(parsed.invoices) ? parsed.invoices.length : 0,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Cloud backup verification failed.',
        code: 'CLOUD_BACKUP_PREP_FAILED',
      });
    }
  });

  app.post('/api/premium/support/authorize', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    try {
      const entitlement = await resolveEntitlement(req);
      if (!entitlement.isPremium) {
        res.status(403).json({
          code: 'PREMIUM_REQUIRED',
          upgradeRequired: true,
          error: 'Priority support requires an active Premium subscription.',
          entitlement,
        });
        return;
      }
      res.json({ authorized: true, priority: 'priority', entitlement });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Support authorization failed.',
        code: 'ENTITLEMENT_CHECK_FAILED',
      });
    }
  });

  // Google Play Billing server-side purchase token verification hook.
  // Never fakes verification or activates Premium without real server credentials.
  app.post('/api/subscription/verify-play-purchase', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    const flags = getBillingConfigFlags();
    const purchaseToken = typeof req.body?.purchaseToken === 'string' ? req.body.purchaseToken.trim() : '';
    const productId = typeof req.body?.productId === 'string' ? req.body.productId.trim() : '';
    const packageName = typeof req.body?.packageName === 'string' ? req.body.packageName.trim() : '';

    if (!purchaseToken || !productId || !packageName) {
      res.status(400).json({
        error: 'purchaseToken, productId, and packageName are required.',
        code: 'INVALID_PURCHASE_REQUEST',
      });
      return;
    }

    if (!flags.googlePlay) {
      res.status(503).json({
        code: 'BILLING_NOT_CONFIGURED',
        error:
          'Google Play Billing server verification is not configured yet. Configure GOOGLE_PLAY_PACKAGE_NAME and GOOGLE_PLAY_SERVICE_ACCOUNT_JSON on the server before activating Premium purchases.',
      });
      return;
    }

    if (packageName !== process.env.GOOGLE_PLAY_PACKAGE_NAME?.trim()) {
      res.status(400).json({ error: 'Package name mismatch.', code: 'PACKAGE_MISMATCH' });
      return;
    }

    res.status(501).json({
      code: 'PROVIDER_VERIFICATION_REQUIRED',
      error:
        'Connect your Google Play Developer API subscriptionsv2 verification client using your server IAM credentials to write /users/{uid}/subscription/current.',
    });
  });

  // Optional Stripe checkout hook — never fakes payments or activates Premium.
  app.post('/api/subscription/web-checkout', requireVerifiedUser, async (req: AuthenticatedRequest, res) => {
    const flags = getBillingConfigFlags();
    const billingCycle: BillingCycle = req.body?.cycle === 'yearly' ? 'yearly' : 'monthly';
    const planSummary = getStripePlanSummary(billingCycle);

    if (flags.stripeConfig.keyMismatchError) {
      res.status(400).json({
        code: 'KEY_MODE_MISMATCH',
        error: flags.stripeConfig.keyMismatchError,
      });
      return;
    }

    if (!flags.stripe) {
      res.status(503).json({
        code: 'STRIPE_NOT_CONFIGURED',
        cycle: billingCycle,
        plan: planSummary,
        error:
          'Optional Stripe checkout is ready for deployment. No charge was made and Premium remains on the Free Edition in preview.',
      });
      return;
    }

    res.status(501).json({
      code: 'PROVIDER_CHECKOUT_REQUIRED',
      plan: planSummary,
      mode: flags.stripeConfig.mode,
      error:
        'Stripe server keys are detected, but live checkout session creation and webhook fulfillment must be connected to your privileged server IAM Firestore writer.',
    });
  });

  app.post('/api/subscription/web-portal', requireVerifiedUser, (_req, res) => {
    const flags = getBillingConfigFlags();
    if (!flags.stripe) {
      res.status(503).json({
        code: 'BILLING_NOT_CONFIGURED',
        error: 'Subscription billing portal is available once a live billing provider is connected.',
      });
      return;
    }
    res.status(501).json({
      code: 'PROVIDER_PORTAL_REQUIRED',
      error: 'Connect your Stripe customer portal session handler with server IAM credentials.',
    });
  });

  app.post('/api/subscription/webhook', (req: AuthenticatedRequest, res) => {
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      res.status(503).json({
        code: 'WEBHOOK_NOT_CONFIGURED',
        error: 'Optional Stripe webhook endpoint is ready for deployment.',
      });
      return;
    }
    const sigHeader = req.headers['stripe-signature'];
    const signature = typeof sigHeader === 'string' ? sigHeader.trim() : '';
    const rawBody = req.rawBody;
    if (!rawBody || !signature || !verifyStripeWebhookSignature(rawBody, signature, webhookSecret)) {
      res.status(401).json({
        error: 'Invalid or missing Stripe webhook signature.',
        code: 'INVALID_WEBHOOK_SIGNATURE',
      });
      return;
    }
    const eventId = typeof req.body?.id === 'string' ? req.body.id : undefined;
    const eventKey = buildWebhookIdempotencyKey('stripe', eventId, rawBody);
    if (!paymentIdempotencyGuard.recordOnce(eventKey)) {
      res.status(200).json({ ok: true, duplicate: true, eventKey });
      return;
    }

    const eventName = typeof req.body?.type === 'string' ? req.body.type : 'unknown';
    res.status(501).json({
      code: 'ENTITLEMENT_WRITER_REQUIRED',
      signatureVerified: true,
      event: eventName,
      eventKey,
      error:
        'Stripe webhook signature verified against raw request bytes and deduplicated. Connect a privileged server-side IAM Firestore writer to fulfill /users/{uid}/subscription/current.',
    });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const staticDir = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(process.cwd(), 'dist');
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`NOVA BILL MAKER server listening on http://localhost:${port}`);
  });
}

void startServer();
