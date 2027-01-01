import { auth } from './firebase';
import type { BillingTransaction, SubscriptionEntitlement } from '../types/models';

export interface PlanCatalogItem {
  id: 'free' | 'premium';
  name: string;
  tagline: string;
  monthlyPrice?: number;
  yearlyPrice?: number;
  monthlyAmountPaise?: number;
  yearlyAmountPaise?: number;
  displayPricing?: {
    monthly: string;
    yearly: string;
  };
  productIds?: {
    monthly: string;
    yearly: string;
  };
  features: string[];
}

export interface PlanCatalogResponse {
  currency: string;
  editions: PlanCatalogItem[];
  billingConfigured: boolean;
  paymentMode?: 'test' | 'live' | 'unconfigured';
  razorpayConfigured?: boolean;
  webhookConfigured?: boolean;
  missingEnvVars?: string[];
  keyMismatchError?: string | null;
  availableProviders: {
    razorpay: boolean;
    googlePlay: boolean;
    stripe: boolean;
  };
}

export interface RazorpayConfigResponse {
  provider: 'razorpay';
  environment: 'sandbox' | 'production';
  configured: boolean;
  webhookConfigured: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  currency: 'INR';
  merchantKycVerified: boolean;
  livePaymentsEnabled: boolean;
  liveCheckoutAllowed: boolean;
  liveGateLocked: boolean;
  liveGateReason: string | null;
  keyMismatchError: string | null;
}

export interface RazorpayOrderCreateResponse {
  ok: boolean;
  code: string;
  message?: string;
  missingEnvVars?: string[];
  orderId?: string;
  amount?: number;
  currency?: 'INR';
  keyId?: string;
  mode?: 'test' | 'live';
  planLabel?: string;
  prefillEmail?: string;
}

export interface RazorpayVerifyResponse {
  ok: boolean;
  code: string;
  message: string;
  signatureVerified?: boolean;
  orderVerified?: boolean;
}

export interface StripeConfigResponse {
  provider: 'stripe';
  configured: boolean;
  webhookConfigured: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  currency: 'INR';
  keyMismatchError: string | null;
}

export interface BillingTransactionsResponse {
  transactions: BillingTransaction[];
  available: boolean;
}

export interface ServerAgingBucket {
  count: number;
  amount: number;
}

export interface ServerAnalyticsResult {
  generatedAt: string;
  year: string;
  summary: {
    activeInvoiceCount: number;
    paidInvoiceCount: number;
    grossBilled: number;
    totalCollected: number;
    outstanding: number;
    totalDiscounted: number;
    collectionRate: number;
    averageInvoiceValue: number;
  };
  aging: {
    current: ServerAgingBucket;
    days1to30: ServerAgingBucket;
    days31to60: ServerAgingBucket;
    days61to90: ServerAgingBucket;
    days90plus: ServerAgingBucket;
  };
  topCustomers: Array<{
    name: string;
    totalBilled: number;
    totalPaid: number;
    invoices: number;
    revenueSharePct: number;
  }>;
  taxBreakdown: Array<{
    label: string;
    rate: number;
    taxableAmount: number;
    taxAmount: number;
  }>;
}

export interface CloudBackupPrepResult {
  authorized: boolean;
  checksumSha256: string;
  payloadSizeBytes: number;
  verifiedAt: string;
  customersCount: number;
  productsCount: number;
  invoicesCount: number;
}

export interface BillingActionResult {
  ok: boolean;
  code: string;
  message: string;
  url?: string;
}

export type PremiumFeatureKey =
  | 'premium_templates'
  | 'advanced_analytics'
  | 'cloud_backup'
  | 'multi_device_sync'
  | 'priority_support';

export function defaultFreeEntitlement(ownerId: string): SubscriptionEntitlement {
  return {
    ownerId,
    edition: 'free',
    status: 'expired',
    isPremium: false,
    hasHadSubscription: false,
    provider: 'none',
    productId: '',
    currentPeriodEnd: '',
    cancelAtPeriodEnd: false,
    verifiedAt: new Date().toISOString(),
    billingConfigured: false,
    paymentMode: 'unconfigured',
    availableProviders: {
      razorpay: false,
      googlePlay: false,
      stripe: false,
    },
    source: 'fallback',
  };
}

async function getAuthHeaders(): Promise<HeadersInit> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to verify your subscription status.');
  }
  const token = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonSafe<T>(resp: Response): Promise<T> {
  const text = await resp.text();
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}

export async function fetchPlanCatalog(): Promise<PlanCatalogResponse> {
  const resp = await fetch('/api/subscription/plans', { method: 'GET' });
  if (!resp.ok) {
    throw new Error('Unable to load plan catalog.');
  }
  return parseJsonSafe<PlanCatalogResponse>(resp);
}

export async function fetchSubscriptionEntitlement(
  uid: string,
): Promise<SubscriptionEntitlement> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/subscription/status', {
      method: 'GET',
      headers,
    });
    if (!resp.ok) {
      return defaultFreeEntitlement(uid);
    }
    const data = await parseJsonSafe<SubscriptionEntitlement>(resp);
    return {
      ...defaultFreeEntitlement(uid),
      ...data,
      ownerId: uid,
      source: 'server',
    };
  } catch {
    return defaultFreeEntitlement(uid);
  }
}

export async function authorizePremiumFeature(feature: PremiumFeatureKey): Promise<{
  authorized: boolean;
  message?: string;
  entitlement?: SubscriptionEntitlement;
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/premium/authorize', {
    method: 'POST',
    headers,
    body: JSON.stringify({ feature }),
  });
  const data = await parseJsonSafe<{
    authorized?: boolean;
    message?: string;
    error?: string;
    entitlement?: SubscriptionEntitlement;
  }>(resp);

  if (!resp.ok || data.authorized !== true) {
    return {
      authorized: false,
      message: data.message || data.error || 'This feature requires an active Premium subscription.',
      entitlement: data.entitlement,
    };
  }
  return { authorized: true, entitlement: data.entitlement };
}

export async function fetchServerAdvancedAnalytics(
  year: string,
): Promise<ServerAnalyticsResult> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/premium/analytics', {
    method: 'POST',
    headers,
    body: JSON.stringify({ year }),
  });
  const data = await parseJsonSafe<ServerAnalyticsResult & { error?: string; code?: string }>(resp);
  if (!resp.ok) {
    throw new Error(data.error || 'Advanced analytics require an active Premium subscription.');
  }
  return data;
}

export async function prepareServerCloudBackup(
  payloadJson: string,
): Promise<CloudBackupPrepResult> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/premium/cloud-backup/prepare', {
    method: 'POST',
    headers,
    body: JSON.stringify({ payloadJson }),
  });
  const data = await parseJsonSafe<CloudBackupPrepResult & { error?: string }>(resp);
  if (!resp.ok || !data.authorized) {
    throw new Error(data.error || 'Cloud backup requires an active Premium subscription.');
  }
  return data;
}

export async function authorizePrioritySupport(): Promise<{
  authorized: boolean;
  priority: 'priority';
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/premium/support/authorize', {
    method: 'POST',
    headers,
  });
  const data = await parseJsonSafe<{ authorized?: boolean; priority?: 'priority'; error?: string }>(
    resp,
  );
  if (!resp.ok || !data.authorized) {
    throw new Error(data.error || 'Priority support requires an active Premium subscription.');
  }
  return { authorized: true, priority: 'priority' };
}

export async function fetchRazorpayConfig(): Promise<RazorpayConfigResponse> {
  const resp = await fetch('/api/subscription/razorpay/config', { method: 'GET' });
  if (!resp.ok) {
    return {
      provider: 'razorpay',
      environment: 'sandbox',
      configured: false,
      webhookConfigured: false,
      mode: 'unconfigured',
      currency: 'INR',
      merchantKycVerified: false,
      livePaymentsEnabled: false,
      liveCheckoutAllowed: false,
      liveGateLocked: true,
      liveGateReason:
        'Live checkout stays locked until an authorized adult merchant account holder completes provider verification and production setup.',
      keyMismatchError: null,
    };
  }
  return parseJsonSafe<RazorpayConfigResponse>(resp);
}

export async function createRazorpayOrderRequest(
  cycle: 'monthly' | 'yearly',
): Promise<RazorpayOrderCreateResponse> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/subscription/razorpay/create-order', {
    method: 'POST',
    headers,
    body: JSON.stringify({ cycle }),
  });
  const data = await parseJsonSafe<{
    code?: string;
    error?: string;
    missingEnvVars?: string[];
    orderId?: string;
    amount?: number;
    currency?: 'INR';
    keyId?: string;
    mode?: 'test' | 'live';
    plan?: { label?: string };
    prefill?: { email?: string };
  }>(resp);

  if (!resp.ok || !data.orderId || !data.keyId || !data.amount) {
    return {
      ok: false,
      code: data.code || 'RAZORPAY_UNAVAILABLE',
      message:
        data.error ||
        'Razorpay India checkout is not configured yet. No charge was made and Premium was not activated.',
      missingEnvVars: data.missingEnvVars,
    };
  }

  return {
    ok: true,
    code: 'ORDER_CREATED',
    orderId: data.orderId,
    amount: data.amount,
    currency: data.currency || 'INR',
    keyId: data.keyId,
    mode: data.mode || 'test',
    planLabel: data.plan?.label || (cycle === 'yearly' ? 'Annual' : 'Monthly'),
    prefillEmail: data.prefill?.email || '',
  };
}

export async function verifyRazorpayPaymentRequest(payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}): Promise<RazorpayVerifyResponse> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/subscription/razorpay/verify-payment', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe<{
    code?: string;
    error?: string;
    signatureVerified?: boolean;
    orderVerified?: boolean;
  }>(resp);

  if (!resp.ok) {
    return {
      ok: false,
      code: data.code || 'VERIFICATION_FAILED',
      message:
        data.error ||
        'Payment could not be verified on the server. Premium was not activated.',
      signatureVerified: data.signatureVerified,
      orderVerified: data.orderVerified,
    };
  }

  return {
    ok: true,
    code: data.code || 'VERIFIED',
    message: 'Payment verified.',
    signatureVerified: true,
    orderVerified: true,
  };
}

export async function fetchStripeConfig(): Promise<StripeConfigResponse> {
  const resp = await fetch('/api/subscription/stripe/config', { method: 'GET' });
  if (!resp.ok) {
    return {
      provider: 'stripe',
      configured: false,
      webhookConfigured: false,
      mode: 'unconfigured',
      currency: 'INR',
      keyMismatchError: null,
    };
  }
  return parseJsonSafe<StripeConfigResponse>(resp);
}

export async function fetchBillingTransactions(): Promise<BillingTransactionsResponse> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/subscription/transactions', {
      method: 'GET',
      headers,
    });
    if (!resp.ok) {
      return { transactions: [], available: false };
    }
    const data = await parseJsonSafe<BillingTransactionsResponse>(resp);
    return {
      transactions: Array.isArray(data.transactions) ? data.transactions : [],
      available: data.available !== false,
    };
  } catch {
    return { transactions: [], available: false };
  }
}

export async function requestWebCheckout(
  cycle: 'monthly' | 'yearly',
): Promise<BillingActionResult> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/subscription/web-checkout', {
    method: 'POST',
    headers,
    body: JSON.stringify({ cycle }),
  });
  const data = await parseJsonSafe<{ code?: string; error?: string; url?: string }>(resp);
  if (!resp.ok) {
    return {
      ok: false,
      code: data.code || 'BILLING_UNAVAILABLE',
      message:
        data.error ||
        'Web billing is not configured yet. No charge was made and Premium was not activated.',
    };
  }
  return {
    ok: true,
    code: 'CHECKOUT_READY',
    message: 'Redirecting to verified checkout...',
    url: data.url,
  };
}

export async function requestBillingPortal(): Promise<BillingActionResult> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/subscription/web-portal', {
    method: 'POST',
    headers,
  });
  const data = await parseJsonSafe<{ code?: string; error?: string; url?: string }>(resp);
  if (!resp.ok) {
    return {
      ok: false,
      code: data.code || 'PORTAL_UNAVAILABLE',
      message:
        data.error ||
        'Billing management portal is unavailable until a payment provider is configured.',
    };
  }
  return {
    ok: true,
    code: 'PORTAL_READY',
    message: 'Opening billing portal...',
    url: data.url,
  };
}

export function formatEntitlementStateLabel(entitlement: SubscriptionEntitlement): string {
  if (entitlement.isPremium && entitlement.status === 'active') return 'Active';
  if (entitlement.status === 'cancelled') {
    return entitlement.isPremium ? 'Cancelled · Access until period end' : 'Cancelled';
  }
  return entitlement.hasHadSubscription ? 'Expired' : 'Free';
}
