import crypto from 'node:crypto';
import { INDIA_PREMIUM_PLANS, type BillingCycle, type PaymentMode } from './razorpayServer.ts';

export interface StripeConfigStatus {
  configured: boolean;
  webhookConfigured: boolean;
  mode: PaymentMode;
  currency: 'INR';
  keyMismatchError: string | null;
  priceIds: {
    monthly: string;
    yearly: string;
  };
}

/**
 * Optional Stripe integration readiness check (non-India / international fallback).
 * Strictly server-side: never returns or exposes STRIPE_SECRET_KEY or STRIPE_WEBHOOK_SECRET.
 */
export function getStripeConfig(): StripeConfigStatus {
  const secretKey = (process.env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  const monthlyPriceId = (process.env.STRIPE_PREMIUM_MONTHLY_PRICE_ID || '').trim();
  const yearlyPriceId = (process.env.STRIPE_PREMIUM_YEARLY_PRICE_ID || '').trim();

  let mode: PaymentMode = 'unconfigured';
  let keyMismatchError: string | null = null;

  if (secretKey) {
    if (secretKey.startsWith('sk_test_')) {
      mode = 'test';
    } else if (secretKey.startsWith('sk_live_')) {
      mode = 'live';
    } else {
      keyMismatchError =
        'Configured Stripe secret key does not match the expected sk_test_ or sk_live_ prefix.';
    }
  }

  const configured = Boolean(secretKey && monthlyPriceId && !keyMismatchError);

  return {
    configured,
    webhookConfigured: Boolean(webhookSecret),
    mode: configured ? mode : 'unconfigured',
    currency: 'INR',
    keyMismatchError,
    priceIds: {
      monthly: monthlyPriceId,
      yearly: yearlyPriceId,
    },
  };
}

export function getStripePlanSummary(cycle: BillingCycle) {
  const plan = INDIA_PREMIUM_PLANS[cycle];
  return {
    cycle,
    productId: plan.productId,
    currency: plan.currency,
    amountInr: plan.amountInr,
    unitAmountMinor: plan.amountPaise,
    displayPrice: plan.displayPrice,
    interval: cycle === 'yearly' ? 'year' : 'month',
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
 * Verifies Stripe webhook signature header (`Stripe-Signature: t=...,v1=...`)
 * against exact raw request bytes using HMAC-SHA256 and constant-time comparison.
 */
export function verifyStripeWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string,
  webhookSecret: string,
  toleranceSeconds: number = 300,
  nowEpochSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
  if (!rawBody || rawBody.length === 0 || !signatureHeader || !webhookSecret) {
    return false;
  }

  const parts = signatureHeader.split(',').map((segment) => segment.trim());
  let timestampStr = '';
  const signatures: string[] = [];

  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === 't') timestampStr = val;
    if (key === 'v1' && val) signatures.push(val);
  }

  if (!timestampStr || !/^\d+$/.test(timestampStr) || signatures.length === 0) {
    return false;
  }

  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || Math.abs(nowEpochSeconds - timestamp) > toleranceSeconds) {
    return false;
  }

  const signedPayload = Buffer.concat([
    Buffer.from(`${timestampStr}.`, 'utf8'),
    rawBody,
  ]);
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload)
    .digest('hex');

  return signatures.some((candidate) => timingSafeHexEqual(expected, candidate));
}
