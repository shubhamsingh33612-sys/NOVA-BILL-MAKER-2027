import React from 'react';
import {
  Check,
  X,
  Cloud,
  Headphones,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  RotateCcw,
  Globe,
  IndianRupee,
  Receipt,
} from 'lucide-react';
import type {
  BillingTransaction,
  CloudBackupRecord,
  SubscriptionEntitlement,
  SupportTicket,
} from '../types/models';
import {
  createRazorpayOrderRequest,
  fetchBillingTransactions,
  fetchRazorpayConfig,
  fetchStripeConfig,
  formatEntitlementStateLabel,
  requestBillingPortal,
  requestWebCheckout,
  verifyRazorpayPaymentRequest,
  type BillingActionResult,
  type RazorpayConfigResponse,
  type StripeConfigResponse,
} from '../lib/subscription';
import { openRazorpayCheckoutModal } from '../lib/razorpay';
import { Button, Field, inputClass } from './ui/NovaPrimitives';

const COMPARISON_ROWS: Array<{
  feature: string;
  free: string | boolean;
  premium: string | boolean;
}> = [
  { feature: 'Invoice creation & editing', free: true, premium: true },
  { feature: 'Customer management & history', free: true, premium: true },
  { feature: 'Product & service catalog', free: true, premium: true },
  { feature: 'PDF invoice templates', free: '3 Free templates', premium: 'All 6 (3 Free + 3 Premium)' },
  { feature: 'Download, print & share PDF', free: true, premium: true },
  { feature: 'Offline drafting & sync', free: true, premium: true },
  { feature: 'Basic sales & pending reports', free: true, premium: true },
  { feature: 'Local JSON backup & restore', free: true, premium: true },
  { feature: 'Server-computed aging & tax analytics', free: false, premium: true },
  { feature: 'Cloud backup snapshots (SHA-256 verified)', free: false, premium: true },
  { feature: 'Multi-device sync manifest', free: false, premium: true },
  { feature: 'Priority support ticket queue', free: false, premium: true },
  { feature: 'Historical data kept after expiry', free: true, premium: true },
];

export function PlansView({
  entitlement,
  refreshingEntitlement,
  onRefreshEntitlement,
  cloudBackups,
  loadingBackups,
  onCreateCloudBackup,
  onRestoreCloudBackup,
  onDeleteCloudBackup,
  supportTickets,
  loadingTickets,
  onCreateSupportTicket,
}: {
  entitlement: SubscriptionEntitlement;
  refreshingEntitlement: boolean;
  onRefreshEntitlement: () => Promise<void>;
  cloudBackups: CloudBackupRecord[];
  loadingBackups: boolean;
  onCreateCloudBackup: (label: string) => Promise<void>;
  onRestoreCloudBackup: (backup: CloudBackupRecord) => Promise<string>;
  onDeleteCloudBackup: (backup: CloudBackupRecord) => Promise<void>;
  supportTickets: SupportTicket[];
  loadingTickets: boolean;
  onCreateSupportTicket: (input: {
    subject: string;
    category: SupportTicket['category'];
    message: string;
  }) => Promise<void>;
}) {
  const [cycle, setCycle] = React.useState<'monthly' | 'yearly'>('monthly');
  const [selectedRail, setSelectedRail] = React.useState<'razorpay' | 'stripe'>('razorpay');
  const [billingBusy, setBillingBusy] = React.useState(false);
  const [billingNotice, setBillingNotice] = React.useState<BillingActionResult | null>(null);
  const [razorpayConfig, setRazorpayConfig] = React.useState<RazorpayConfigResponse | null>(null);
  const [stripeConfig, setStripeConfig] = React.useState<StripeConfigResponse | null>(null);
  const [transactions, setTransactions] = React.useState<BillingTransaction[]>([]);
  const [loadingTransactions, setLoadingTransactions] = React.useState(false);

  const [backupLabel, setBackupLabel] = React.useState('');
  const [backupBusy, setBackupBusy] = React.useState(false);
  const [backupFeedback, setBackupFeedback] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [ticketSubject, setTicketSubject] = React.useState('');
  const [ticketCategory, setTicketCategory] = React.useState<SupportTicket['category']>('general');
  const [ticketMessage, setTicketMessage] = React.useState('');
  const [ticketBusy, setTicketBusy] = React.useState(false);
  const [ticketFeedback, setTicketFeedback] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadBillingHistory = React.useCallback(async () => {
    setLoadingTransactions(true);
    try {
      const res = await fetchBillingTransactions();
      setTransactions(res.transactions);
    } finally {
      setLoadingTransactions(false);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    void Promise.all([
      fetchRazorpayConfig().catch(() => null),
      fetchStripeConfig().catch(() => null),
    ]).then(([rzp, str]) => {
      if (!active) return;
      setRazorpayConfig(rzp);
      setStripeConfig(str);
    });
    void loadBillingHistory();
    return () => {
      active = false;
    };
  }, [loadBillingHistory]);

  const stateLabel = formatEntitlementStateLabel(entitlement);
  const periodEndFormatted = entitlement.currentPeriodEnd
    ? (() => {
        const d = new Date(entitlement.currentPeriodEnd);
        return Number.isNaN(d.getTime()) ? entitlement.currentPeriodEnd : d.toLocaleDateString();
      })()
    : '';

  const providerLabel =
    entitlement.provider === 'google_play'
      ? 'Google Play'
      : entitlement.provider === 'razorpay'
        ? 'Razorpay (India)'
        : entitlement.provider === 'stripe'
          ? 'Stripe'
          : '';

  const handleCheckout = async () => {
    setBillingBusy(true);
    setBillingNotice(null);
    try {
      if (selectedRail === 'stripe') {
        const stripeRes = await requestWebCheckout(cycle);
        setBillingNotice({
          ok: stripeRes.ok,
          code: stripeRes.code,
          message: stripeRes.message,
        });
        return;
      }

      if (razorpayConfig?.environment === 'production' && !razorpayConfig.liveCheckoutAllowed) {
        setBillingNotice({
          ok: false,
          code: 'LIVE_CHECKOUT_LOCKED',
          message:
            razorpayConfig.liveGateReason ||
            'Live payments are locked until merchant account verification is completed. No charge was made.',
        });
        return;
      }

      const orderRes = await createRazorpayOrderRequest(cycle);
      if (!orderRes.ok || !orderRes.orderId || !orderRes.keyId || !orderRes.amount) {
        setBillingNotice({
          ok: false,
          code: orderRes.code,
          message:
            orderRes.message ||
            'Razorpay India sandbox checkout is ready for deployment. No charge was made and the workspace remains on Free Edition.',
        });
        return;
      }

      await openRazorpayCheckoutModal({
        keyId: orderRes.keyId,
        orderId: orderRes.orderId,
        amountPaise: orderRes.amount,
        planLabel: orderRes.planLabel || (cycle === 'yearly' ? 'Annual' : 'Monthly'),
        mode: orderRes.mode || 'test',
        userEmail: orderRes.prefillEmail,
        onSuccess: (payload) => {
          void (async () => {
            setBillingBusy(true);
            try {
              const verifyRes = await verifyRazorpayPaymentRequest(payload);
              setBillingNotice({
                ok: verifyRes.ok,
                code: verifyRes.code,
                message: verifyRes.message,
              });
              await onRefreshEntitlement();
              await loadBillingHistory();
            } catch (err) {
              setBillingNotice({
                ok: false,
                code: 'VERIFY_ERROR',
                message: err instanceof Error ? err.message : 'Unable to verify payment.',
              });
            } finally {
              setBillingBusy(false);
            }
          })();
        },
        onDismiss: () => {
          setBillingNotice({
            ok: false,
            code: 'CHECKOUT_CANCELLED',
            message: 'Payment modal closed. No charge was verified and Premium remains unchanged.',
          });
        },
      });
    } catch (err) {
      setBillingNotice({
        ok: false,
        code: 'CHECKOUT_ERROR',
        message: err instanceof Error ? err.message : 'Unable to start checkout.',
      });
    } finally {
      setBillingBusy(false);
    }
  };

  const handlePortal = async () => {
    setBillingBusy(true);
    setBillingNotice(null);
    try {
      const result = await requestBillingPortal();
      setBillingNotice(result);
    } catch (err) {
      setBillingNotice({
        ok: false,
        code: 'PORTAL_ERROR',
        message: err instanceof Error ? err.message : 'Unable to open billing portal.',
      });
    } finally {
      setBillingBusy(false);
    }
  };

  const handleBackupCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackupBusy(true);
    setBackupFeedback(null);
    try {
      await onCreateCloudBackup(backupLabel.trim() || `Snapshot ${new Date().toLocaleDateString()}`);
      setBackupLabel('');
      setBackupFeedback({ type: 'ok', text: 'Cloud backup verified and saved.' });
    } catch (err) {
      setBackupFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not create cloud backup.',
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleBackupRestore = async (backup: CloudBackupRecord) => {
    setBackupBusy(true);
    setBackupFeedback(null);
    try {
      const msg = await onRestoreCloudBackup(backup);
      setBackupFeedback({ type: 'ok', text: msg });
    } catch (err) {
      setBackupFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not restore cloud backup.',
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketMessage.trim()) {
      setTicketFeedback({ type: 'err', text: 'Enter both a subject and message.' });
      return;
    }
    setTicketBusy(true);
    setTicketFeedback(null);
    try {
      await onCreateSupportTicket({
        subject: ticketSubject.trim(),
        category: ticketCategory,
        message: ticketMessage.trim(),
      });
      setTicketSubject('');
      setTicketMessage('');
      setTicketFeedback({ type: 'ok', text: 'Priority support request submitted.' });
    } catch (err) {
      setTicketFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to submit support request.',
      });
    } finally {
      setTicketBusy(false);
    }
  };

  const statusToneClass = entitlement.isPremium
    ? 'text-[#2563EB] dark:text-[#60A5FA]'
    : entitlement.status === 'cancelled' || entitlement.hasHadSubscription
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-slate-600 dark:text-slate-300';

  return (
    <div className="space-y-8 max-w-5xl">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
            Plans &amp; editions
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Compare Free and Premium capabilities, verify subscription status, and manage cloud features
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={refreshingEntitlement}
          onClick={() => {
            void onRefreshEntitlement();
            void loadBillingHistory();
          }}
        >
          <RefreshCw className={`w-4 h-4 ${refreshingEntitlement ? 'animate-spin' : ''}`} />
          Verify status
        </Button>
      </div>

      {/* Current Edition & Subscription State */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Current workspace edition
            </p>
            <h2 className="font-display text-2xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
              {entitlement.isPremium ? 'Premium Edition' : 'Free Edition'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Status:{' '}
              <span className={`font-semibold ${statusToneClass}`}>{stateLabel}</span>
              {providerLabel ? ` · Provider: ${providerLabel}` : ''}
              {periodEndFormatted ? ` · Period ends: ${periodEndFormatted}` : ''}
              {entitlement.source === 'fallback' ? ' · Offline fallback (Free)' : ' · Server verified'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {entitlement.isPremium ? (
              <Button variant="outline" size="sm" disabled={billingBusy} onClick={() => void handlePortal()}>
                Manage subscription
              </Button>
            ) : (
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B1628] border border-[#E2E8F0] dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCycle('monthly')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    cycle === 'monthly'
                      ? 'bg-white dark:bg-[#2563EB] text-[#0B1B34] dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setCycle('yearly')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    cycle === 'yearly'
                      ? 'bg-white dark:bg-[#2563EB] text-[#0B1B34] dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Annual
                </button>
              </div>
            )}
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-3 border-t border-[#E2E8F0] dark:border-slate-800">
          Your invoices, customers, products, and past cloud backups remain safe and accessible even if a Premium subscription expires or is cancelled.
        </p>
      </section>

      {/* Side-by-Side Edition Upgrade Panel */}
      <section className="grid md:grid-cols-2 gap-5">
        {/* Free Edition Card */}
        <div className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 flex flex-col gap-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">FREE EDITION</p>
            <h3 className="font-display text-xl font-bold text-[#0B1B34] dark:text-white">
              Core Invoicing
            </h3>
            <p className="font-mono text-2xl font-semibold text-[#0B1B34] dark:text-white tabular-nums pt-1">
              ₹0 <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">/ forever</span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete billing essentials with offline support and local JSON backups.
            </p>
          </div>
          <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-200 flex-1">
            {[
              'Unlimited invoices, customers & products',
              '3 Free PDF templates (Modern, Classic, Minimal)',
              'Basic sales, tax & pending payment reports',
              'Local JSON backup & restore',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <Button variant="outline" className="w-full" disabled>
            {!entitlement.isPremium ? 'Active edition' : 'Included in Premium'}
          </Button>
        </div>

        {/* Premium Edition Card */}
        <div className="bg-[#0B1B34] text-white border border-[#1E3A63] rounded-xl p-6 flex flex-col gap-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#60A5FA]">
              PREMIUM EDITION
              {razorpayConfig?.liveCheckoutAllowed === true
                ? ' · RAZORPAY LIVE'
                : ' · SANDBOX · LIVE LOCKED'}
            </p>
            <h3 className="font-display text-xl font-bold text-white">
              Executive Suite &amp; Cloud Sync
            </h3>
            <p className="font-mono text-2xl font-semibold text-white tabular-nums pt-1">
              {cycle === 'yearly' ? '₹1,499' : '₹299'}{' '}
              <span className="font-sans text-xs font-normal text-blue-200/85">
                / {cycle === 'yearly' ? 'year' : 'month'}
              </span>
            </p>
            <p className="text-xs text-blue-200/85">
              {cycle === 'yearly'
                ? 'Save ₹2,089/year compared to ₹299/month.'
                : 'Or ₹1,499/year (save ₹2,089/year vs. monthly).'}
            </p>
            <p className="text-[11px] text-blue-200/75 pt-0.5">
              Product ID:{' '}
              <span className="font-mono text-white">
                {cycle === 'yearly' ? 'nova_premium_yearly' : 'nova_premium_monthly'}
              </span>
              {' · '}India web checkout via Razorpay; Android via Google Play Billing.
            </p>
          </div>
          <ul className="space-y-2.5 text-sm text-blue-50 flex-1">
            {[
              'Everything in Free Edition',
              '3 Premium PDF templates (Executive Suite, Aura Fusion, Corporate Ledger)',
              'Server-computed aging buckets & top customer analytics',
              'SHA-256 verified cloud backup & multi-device sync',
              'Priority support ticket queue',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="space-y-2.5">
            {!entitlement.isPremium ? (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#071120] border border-[#1E3A63]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRail('razorpay');
                    setBillingNotice(null);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    selectedRail === 'razorpay'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-blue-200/80 hover:text-white'
                  }`}
                >
                  Razorpay (India)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRail('stripe');
                    setBillingNotice(null);
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                    selectedRail === 'stripe'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-blue-200/80 hover:text-white'
                  }`}
                >
                  Stripe (Optional)
                </button>
              </div>
            ) : null}

            <Button
              variant="primary"
              className="w-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white"
              disabled={
                billingBusy ||
                entitlement.isPremium ||
                (selectedRail === 'razorpay' &&
                  razorpayConfig?.environment === 'production' &&
                  !razorpayConfig.liveCheckoutAllowed)
              }
              onClick={() => void handleCheckout()}
            >
              {entitlement.isPremium
                ? 'Premium active'
                : billingBusy
                  ? 'Connecting to payment gateway...'
                  : selectedRail === 'stripe'
                    ? `Continue with Stripe (${cycle === 'yearly' ? '₹1,499/yr' : '₹299/mo'})`
                    : razorpayConfig?.liveCheckoutAllowed === true
                      ? `Pay ${cycle === 'yearly' ? '₹1,499/year' : '₹299/month'} with Razorpay`
                      : razorpayConfig?.environment === 'production'
                        ? 'Live checkout locked'
                        : `Pay with Razorpay Sandbox (${cycle === 'yearly' ? '₹1,499' : '₹299'})`}
            </Button>

            {billingNotice ? (
              <div className="rounded-lg border border-blue-400/30 bg-blue-950/70 px-3.5 py-2.5 text-xs text-blue-100 leading-relaxed">
                {billingNotice.message}
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px] text-blue-200/85">
              <div className="flex items-center gap-1.5">
                <IndianRupee className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                <span>
                  Razorpay:{' '}
                  {razorpayConfig?.liveCheckoutAllowed
                    ? 'Live'
                    : razorpayConfig?.configured
                      ? 'Test (live locked)'
                      : 'Sandbox (live locked)'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                <span>
                  Stripe: {stripeConfig?.configured ? (stripeConfig.mode === 'test' ? 'Test' : 'Live') : 'Optional'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                <span>
                  Play Billing: {entitlement.availableProviders.googlePlay ? 'Connected' : 'Android ready'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Calm Security & Multi-Rail Verification Summary */}
      <section className="rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#0F1E36] p-5 space-y-3">
        <div className="flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
          <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Premium features unlock strictly after server-side payment signature and order verification. No payments are simulated and no client-side action can activate Premium.
          </p>
        </div>
        <div className="pt-3 border-t border-[#E2E8F0] dark:border-slate-800 grid sm:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1">
            <p className="font-semibold text-[#0B1B34] dark:text-white">Razorpay (India)</p>
            <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
              Primary web checkout rail for INR ₹299/month and ₹1,499/year with HMAC-SHA256 order and webhook verification.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-[#0B1B34] dark:text-white">Stripe (Optional)</p>
            <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
              Optional international checkout architecture with timestamped raw-body webhook signature validation.
            </p>
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-[#0B1B34] dark:text-white">Google Play Billing</p>
            <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
              Native Android subscription architecture linked to <span className="font-mono text-[#0B1B34] dark:text-slate-200">nova_premium_monthly</span> and <span className="font-mono text-[#0B1B34] dark:text-slate-200">nova_premium_yearly</span>.
            </p>
          </div>
        </div>
      </section>

      {/* Subscription Status & Transaction History */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Receipt className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1B34] dark:text-white">
                Billing &amp; transaction history
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Verified subscription payments across Razorpay, Stripe, and Google Play
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={loadingTransactions}
            onClick={() => void loadBillingHistory()}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingTransactions ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0] dark:divide-slate-800 border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0B1628]">
          <div className="px-5 py-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Edition</p>
            <p className="text-sm font-semibold text-[#0B1B34] dark:text-white mt-0.5">
              {entitlement.isPremium ? 'Premium' : 'Free'}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Status</p>
            <p className={`text-sm font-semibold mt-0.5 ${statusToneClass}`}>{stateLabel}</p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Active provider</p>
            <p className="text-sm font-semibold text-[#0B1B34] dark:text-white mt-0.5">
              {providerLabel || 'None'}
            </p>
          </div>
          <div className="px-5 py-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Period end</p>
            <p className="text-sm font-mono tabular-nums text-[#0B1B34] dark:text-white mt-0.5">
              {periodEndFormatted || '—'}
            </p>
          </div>
        </div>

        {loadingTransactions ? (
          <p className="px-5 py-6 text-xs text-slate-500 dark:text-slate-400">
            Loading verified billing history...
          </p>
        ) : transactions.length === 0 ? (
          <div className="px-5 py-8 text-center space-y-1">
            <p className="text-sm font-medium text-[#0B1B34] dark:text-white">
              No verified billing transactions yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Completed Razorpay, Stripe, or Google Play subscription payments will appear here automatically after server verification.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] dark:bg-[#0B1628] border-b border-[#E2E8F0] dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="text-left font-medium py-2.5 px-5">Date</th>
                  <th className="text-left font-medium py-2.5 px-4">Plan</th>
                  <th className="text-left font-medium py-2.5 px-4">Provider</th>
                  <th className="text-left font-medium py-2.5 px-4">Reference</th>
                  <th className="text-right font-medium py-2.5 px-4">Amount</th>
                  <th className="text-right font-medium py-2.5 px-5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 px-5 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {tx.createdAt ? new Date(tx.createdAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#0B1B34] dark:text-white capitalize">
                      Premium {tx.cycle}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                      {tx.provider === 'google_play'
                        ? 'Google Play'
                        : tx.provider === 'razorpay'
                          ? 'Razorpay'
                          : 'Stripe'}
                      {tx.mode === 'test' ? ' (Test)' : ''}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                      {tx.referenceId}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-[#0B1B34] dark:text-white">
                      ₹{tx.amountInr.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-5 text-right text-xs font-medium capitalize text-[#2563EB] dark:text-[#60A5FA]">
                      {tx.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Free vs Premium Feature Comparison Table */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800">
          <h2 className="font-display text-base font-bold text-[#0B1B34] dark:text-white">
            Free vs. Premium comparison
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Consistent capabilities across Web and Android
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F8FAFC] dark:bg-[#0B1628] border-b border-[#E2E8F0] dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="text-left font-medium py-3 px-5">Feature</th>
                <th className="text-center font-medium py-3 px-4 w-44">Free Edition</th>
                <th className="text-center font-semibold py-3 px-4 w-48 text-[#2563EB] dark:text-[#60A5FA]">
                  Premium Edition
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature}>
                  <td className="py-3 px-5 text-[#0B1B34] dark:text-slate-100">{row.feature}</td>
                  <td className="py-3 px-4 text-center text-xs text-slate-600 dark:text-slate-300">
                    {typeof row.free === 'boolean' ? (
                      row.free ? (
                        <Check className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] mx-auto" />
                      ) : (
                        <X className="w-4 h-4 text-slate-300 dark:text-slate-600 mx-auto" />
                      )
                    ) : (
                      row.free
                    )}
                  </td>
                  <td className="py-3 px-4 text-center text-xs font-medium text-[#0B1B34] dark:text-white">
                    {typeof row.premium === 'boolean' ? (
                      row.premium ? (
                        <Check className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] mx-auto" />
                      ) : (
                        <X className="w-4 h-4 text-slate-300 dark:text-slate-600 mx-auto" />
                      )
                    ) : (
                      row.premium
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cloud Backup & Multi-Device Sync */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Cloud className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1B34] dark:text-white">
                Cloud backup &amp; multi-device sync
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Save SHA-256 verified workspace snapshots for instant restore across devices.
              </p>
            </div>
          </div>
          {!entitlement.isPremium ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Lock className="w-3.5 h-3.5" />
              New snapshots require Premium
            </span>
          ) : null}
        </div>

        <form onSubmit={handleBackupCreate} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={backupLabel}
            onChange={(e) => setBackupLabel(e.target.value)}
            placeholder="Snapshot label (e.g., Month-end close)"
            disabled={!entitlement.isPremium || backupBusy}
            className={`${inputClass} flex-1`}
          />
          <Button type="submit" disabled={!entitlement.isPremium || backupBusy}>
            {backupBusy ? 'Working...' : 'Save cloud snapshot'}
          </Button>
        </form>

        {backupFeedback ? (
          <div
            className={`rounded-lg px-3.5 py-2.5 text-xs border ${
              backupFeedback.type === 'ok'
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
            }`}
          >
            {backupFeedback.text}
          </div>
        ) : null}

        {loadingBackups ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Loading cloud snapshots...</p>
        ) : cloudBackups.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
            No cloud snapshots saved yet. Local JSON backup remains available free in Settings.
          </p>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800 border-t border-[#E2E8F0] dark:border-slate-800">
            {cloudBackups.map((b) => (
              <div
                key={b.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-[#0B1B34] dark:text-white truncate">
                    {b.label}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                    {b.customersCount} clients · {b.productsCount} items · {b.invoicesCount} invoices · {(b.payloadSizeBytes / 1024).toFixed(1)} KB
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono truncate">
                    SHA-256: {b.checksumSha256.slice(0, 16)}… · {b.deviceLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={backupBusy}
                    onClick={() => void handleBackupRestore(b)}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore
                  </Button>
                  <button
                    type="button"
                    aria-label="Delete snapshot"
                    disabled={backupBusy}
                    onClick={() => void onDeleteCloudBackup(b)}
                    className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Priority Support Queue */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Headphones className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-base font-bold text-[#0B1B34] dark:text-white">
                Priority support
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Submit priority requests routed with your workspace account identifier.
              </p>
            </div>
          </div>
          {!entitlement.isPremium ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Lock className="w-3.5 h-3.5" />
              Requires active Premium
            </span>
          ) : null}
        </div>

        <form onSubmit={handleTicketSubmit} className="space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <Field label="Subject">
                <input
                  type="text"
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  disabled={!entitlement.isPremium || ticketBusy}
                  placeholder="Describe your request"
                  className={inputClass}
                />
              </Field>
            </div>
            <Field label="Category">
              <select
                value={ticketCategory}
                onChange={(e) => setTicketCategory(e.target.value as SupportTicket['category'])}
                disabled={!entitlement.isPremium || ticketBusy}
                className={inputClass}
              >
                <option value="general">General</option>
                <option value="billing">Billing</option>
                <option value="templates">PDF Templates</option>
                <option value="sync">Cloud Sync</option>
                <option value="technical">Technical</option>
              </select>
            </Field>
          </div>
          <Field label="Details">
            <textarea
              rows={3}
              value={ticketMessage}
              onChange={(e) => setTicketMessage(e.target.value)}
              disabled={!entitlement.isPremium || ticketBusy}
              placeholder="Include invoice numbers or steps to reproduce if applicable"
              className={inputClass}
            />
          </Field>
          <Button type="submit" disabled={!entitlement.isPremium || ticketBusy}>
            {ticketBusy ? 'Submitting...' : 'Submit priority ticket'}
          </Button>
        </form>

        {ticketFeedback ? (
          <div
            className={`rounded-lg px-3.5 py-2.5 text-xs border ${
              ticketFeedback.type === 'ok'
                ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
            }`}
          >
            {ticketFeedback.text}
          </div>
        ) : null}

        {loadingTickets ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Loading ticket history...</p>
        ) : supportTickets.length > 0 ? (
          <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800 border-t border-[#E2E8F0] dark:border-slate-800">
            {supportTickets.map((t) => (
              <div key={t.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[#0B1B34] dark:text-white">
                    {t.subject}
                  </p>
                  <span className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] capitalize">
                    {t.priority} · {t.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                  {t.category}
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line">
                  {t.message}
                </p>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
