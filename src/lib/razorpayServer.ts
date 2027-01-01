import crypto from 'node:crypto';

export type BillingCycle = 'monthly' | 'yearly';
export type PaymentEnvironment = 'sandbox' | 'production';
export type PaymentMode = 'test' | 'live' | 'unconfigured';

export interface PremiumPlanSpec {
  cycle: BillingCycle;
  productId: string;
  label: string;
  currency: 'INR';
  amountInr: number;
  amountPaise: number;
  displayPrice: string;
  periodDays: number;
}

export const INDIA_PREMIUM_PLANS: Record<BillingCycle, PremiumPlanSpec> = {
  monthly: {
    cycle: 'monthly',
    productId: 'nova_premium_monthly',
    label: 'Monthly',
    currency: 'INR',
    amountInr: 299,
    amountPaise: 29900,
    displayPrice: '₹299/month',
    periodDays: 30,
  },
  yearly: {
    cycle: 'yearly',
    productId: 'nova_premium_yearly',
    label: 'Annual',
    currency: 'INR',
    amountInr: 1499,
    amountPaise: 149900,
    displayPrice: '₹1,499/year',
    periodDays: 365,
  },
};

export interface RazorpayConfigStatus {
  environment: PaymentEnvironment;
  configured: boolean;
  webhookConfigured: boolean;
  mode: PaymentMode;
  keyId: string; // Public key ID only (never the secret)
  keyMismatchError: string | null;
  merchantKycVerified: boolean;
  livePaymentsEnabled: boolean;
  liveCheckoutAllowed: boolean;
  liveGateLocked: boolean;
  liveGateReason: string | null;
  missingEnvVars: string[];
  planIds: {
    monthly: string;
    yearly: string;
  };
}

export interface RazorpayServerSecrets {
  environment: PaymentEnvironment;
  mode: PaymentMode;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  planIds: {
    monthly: string;
    yearly: string;
  };
}

function resolveEnvironment(): PaymentEnvironment {
  const raw = (process.env.RAZORPAY_MODE || 'sandbox').trim().toLowerCase();
  return raw === 'production' || raw === 'live' ? 'production' : 'sandbox';
}

function readEnvFlag(name: string): boolean {
  return (process.env[name] || '').trim().toLowerCase() === 'true';
}

/**
 * Strictly reads separated sandbox vs. production Razorpay credentials so
 * test and live keys can never cross-contaminate.
 */
function readScopedCredentials(env: PaymentEnvironment) {
  if (env === 'production') {
    return {
      keyId: (process.env.RAZORPAY_PROD_KEY_ID || '').trim(),
      keySecret: (process.env.RAZORPAY_PROD_KEY_SECRET || '').trim(),
      webhookSecret: (process.env.RAZORPAY_PROD_WEBHOOK_SECRET || '').trim(),
      monthlyPlanId: (process.env.RAZORPAY_PROD_PLAN_MONTHLY_ID || '').trim(),
      yearlyPlanId: (process.env.RAZORPAY_PROD_PLAN_YEARLY_ID || '').trim(),
      names: {
        keyId: 'RAZORPAY_PROD_KEY_ID',
        keySecret: 'RAZORPAY_PROD_KEY_SECRET',
        webhookSecret: 'RAZORPAY_PROD_WEBHOOK_SECRET',
      },
      expectedPrefix: 'rzp_live_',
    };
  }

  // Sandbox falls back cleanly to legacy unsuffixed names only in sandbox mode.
  return {
    keyId: (process.env.RAZORPAY_SANDBOX_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim(),
    keySecret: (process.env.RAZORPAY_SANDBOX_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET || '').trim(),
    webhookSecret: (process.env.RAZORPAY_SANDBOX_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET || '').trim(),
    monthlyPlanId: (process.env.RAZORPAY_SANDBOX_PLAN_MONTHLY_ID || process.env.RAZORPAY_PLAN_MONTHLY_ID || '').trim(),
    yearlyPlanId: (process.env.RAZORPAY_SANDBOX_PLAN_YEARLY_ID || process.env.RAZORPAY_PLAN_YEARLY_ID || '').trim(),
    names: {
      keyId: 'RAZORPAY_SANDBOX_KEY_ID',
      keySecret: 'RAZORPAY_SANDBOX_KEY_SECRET',
      webhookSecret: 'RAZORPAY_SANDBOX_WEBHOOK_SECRET',
    },
    expectedPrefix: 'rzp_test_',
  };
}

/**
 * Returns ONLY non-secret public readiness metadata safe for client status responses.
 */
export function getRazorpayConfig(): RazorpayConfigStatus {
  const environment = resolveEnvironment();
  const scoped = readScopedCredentials(environment);
  const merchantKycVerified = readEnvFlag('MERCHANT_KYC_VERIFIED');
  const livePaymentsEnabled = readEnvFlag('LIVE_PAYMENTS_ENABLED');

  const missingEnvVars: string[] = [];
  if (!scoped.keyId) missingEnvVars.push(scoped.names.keyId);
  if (!scoped.keySecret) missingEnvVars.push(scoped.names.keySecret);
  if (!scoped.webhookSecret) missingEnvVars.push(scoped.names.webhookSecret);

  let keyMismatchError: string | null = null;
  if (scoped.keyId && !scoped.keyId.startsWith(scoped.expectedPrefix)) {
    keyMismatchError =
      environment === 'production'
        ? `Production mode requires a live Razorpay key starting with "rzp_live_".`
        : `Sandbox mode requires a test Razorpay key starting with "rzp_test_".`;
  }

  const configured = Boolean(scoped.keyId && scoped.keySecret && !keyMismatchError);
  const desiredMode: PaymentMode = environment === 'production' ? 'live' : 'test';

  // Explicit safety gate: live checkout stays locked unless BOTH merchant KYC
  // verification and live payments flag are explicitly enabled on the server.
  const liveCheckoutAllowed =
    environment === 'production' && configured && merchantKycVerified && livePaymentsEnabled;
  const liveGateLocked = !(merchantKycVerified && livePaymentsEnabled);

  let liveGateReason: string | null = null;
  if (environment === 'production' && !merchantKycVerified) {
    liveGateReason =
      'Live checkout is locked until an authorized adult merchant account holder completes provider KYC verification.';
  } else if (environment === 'production' && !livePaymentsEnabled) {
    liveGateReason =
      'Live checkout is locked pending explicit production payment enablement by the merchant account holder.';
  } else if (environment === 'sandbox' && liveGateLocked) {
    liveGateReason =
      'Operating in sandbox-safe mode. Real payments stay locked until merchant verification and production setup are completed.';
  }

  return {
    environment,
    configured,
    webhookConfigured: Boolean(scoped.webhookSecret),
    mode: configured ? desiredMode : 'unconfigured',
    keyId: configured && (environment === 'sandbox' || liveCheckoutAllowed) ? scoped.keyId : '',
    keyMismatchError,
    merchantKycVerified,
    livePaymentsEnabled,
    liveCheckoutAllowed,
    liveGateLocked,
    liveGateReason,
    missingEnvVars,
    planIds: {
      monthly: scoped.monthlyPlanId,
      yearly: scoped.yearlyPlanId,
    },
  };
}

/**
 * Server-only helper returning active scoped credentials. Never serialize to HTTP responses.
 */
export function getRazorpayServerSecrets(): RazorpayServerSecrets {
  const status = getRazorpayConfig();
  const scoped = readScopedCredentials(status.environment);
  return {
    environment: status.environment,
    mode: status.mode,
    keyId: scoped.keyId,
    keySecret: scoped.keySecret,
    webhookSecret: scoped.webhookSecret,
    planIds: {
      monthly: scoped.monthlyPlanId,
      yearly: scoped.yearlyPlanId,
    },
  };
}

function timingSafeHexEqual(expectedHex: string, receivedHex: string): boolean {
  if (!expectedHex || !receivedHex) return false;
  if (!/^[a-f0-9]+$/i.test(expectedHex) || !/^[a-f0-9]+$/i.test(receivedHex)) {
    return false;
  }
  const a = Buffer.from(expectedHex.toLowerCase(), 'hex');
  const b = Buffer.from(receivedHex.toLowerCase(), 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Verifies Razorpay Checkout payment signature:
 * HMAC_SHA256(orderId + "|" + paymentId, keySecret)
 */
export function verifyRazorpayPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  keySecret: string,
): boolean {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const payload = `${orderId}|${paymentId}`;
  const expected = crypto.createHmac('sha256', keySecret).update(payload, 'utf8').digest('hex');
  return timingSafeHexEqual(expected, signature.trim());
}

/**
 * Verifies Razorpay webhook signature against exact raw request bytes:
 * HMAC_SHA256(rawBody, webhookSecret)
 */
export function verifyRazorpayWebhookSignature(
  rawBody: Buffer,
  signature: string,
  webhookSecret: string,
): boolean {
  if (!rawBody || rawBody.length === 0 || !signature || !webhookSecret) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return timingSafeHexEqual(expected, signature.trim());
}

export interface RazorpayOrderResponse {
  id: string;
  entity: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string;
  status: string;
  notes?: Record<string, string>;
}

export interface RazorpayPaymentResponse {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  status: string;
  order_id?: string;
  refund_status?: string | null;
  amount_refunded?: number;
  notes?: Record<string, string>;
}

function razorpayAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64')}`;
}

export async function createRazorpayOrder(params: {
  keyId: string;
  keySecret: string;
  plan: PremiumPlanSpec;
  uid: string;
  email: string;
  idempotencyKey?: string;
}): Promise<RazorpayOrderResponse> {
  const receipt = `nova_${params.plan.cycle}_${Date.now()}`.slice(0, 40);
  const headers: Record<string, string> = {
    Authorization: razorpayAuthHeader(params.keyId, params.keySecret),
    'Content-Type': 'application/json',
  };
  if (params.idempotencyKey) {
    headers['X-Razorpay-Idempotency'] = params.idempotencyKey.slice(0, 64);
  }
  const resp = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      amount: params.plan.amountPaise,
      currency: params.plan.currency,
      receipt,
      notes: {
        ownerId: params.uid,
        productId: params.plan.productId,
        cycle: params.plan.cycle,
        email: params.email.slice(0, 120),
        mode: params.keyId.startsWith('rzp_test_') ? 'test' : 'live',
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Razorpay order creation failed (HTTP ${resp.status}): ${errText.slice(0, 200)}`);
  }
  return (await resp.json()) as RazorpayOrderResponse;
}

export async function fetchRazorpayOrder(params: {
  keyId: string;
  keySecret: string;
  orderId: string;
}): Promise<RazorpayOrderResponse> {
  const resp = await fetch(
    `https://api.razorpay.com/v1/orders/${encodeURIComponent(params.orderId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: razorpayAuthHeader(params.keyId, params.keySecret),
      },
    },
  );
  if (!resp.ok) {
    throw new Error(`Unable to verify Razorpay order (HTTP ${resp.status})`);
  }
  return (await resp.json()) as RazorpayOrderResponse;
}

export async function fetchRazorpayPayment(params: {
  keyId: string;
  keySecret: string;
  paymentId: string;
}): Promise<RazorpayPaymentResponse> {
  const resp = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: razorpayAuthHeader(params.keyId, params.keySecret),
      },
    },
  );
  if (!resp.ok) {
    throw new Error(`Unable to verify Razorpay payment (HTTP ${resp.status})`);
  }
  return (await resp.json()) as RazorpayPaymentResponse;
}
