import React from 'react';
import { ShieldCheck, FileText, WifiOff, Calculator } from 'lucide-react';
import { BrandLogo, Button, NOVA_DEFAULT_LOGO } from './ui/NovaPrimitives';

const AUTH_BACKDROP = '/src/assets/images/nova_auth_backdrop_1798712890283.jpg';

export function AuthScreen({
  onGoogleSignIn,
  signingIn,
  error,
}: {
  onGoogleSignIn: () => void;
  signingIn: boolean;
  error: string | null;
}) {
  return (
    <div className="min-h-screen bg-white dark:bg-[#071120] grid lg:grid-cols-12 items-stretch">
      {/* Visual Brand Column */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden bg-[#0B1B34]">
        <img
          src={AUTH_BACKDROP}
          alt="NOVA BILL MAKER architectural surface"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1B34]/90 via-[#0B1B34]/45 to-[#0B1B34]/20" />
        <div className="relative z-10 flex flex-col justify-between p-12 text-white w-full">
          <div className="flex items-center gap-3">
            <BrandLogo src={NOVA_DEFAULT_LOGO} size="md" />
            <span className="font-display font-bold text-lg tracking-tight">
              NOVA BILL MAKER
            </span>
          </div>

          <div className="max-w-lg space-y-6">
            <h1 className="font-display text-4xl font-bold leading-tight text-balance">
              Commercial invoicing engineered for clarity and speed.
            </h1>
            <p className="text-base text-blue-100/90 leading-relaxed">
              Manage customers, reusable products, tax-accurate invoices, PDF exports, and revenue reporting in one isolated business workspace synced across sessions.
            </p>
            <div className="grid grid-cols-2 gap-5 pt-4 border-t border-white/15">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Calculator className="w-4 h-4 text-[#60A5FA]" />
                  Verified calculations
                </div>
                <p className="text-xs text-blue-100/80">
                  Automatic discounts, taxes, and server-validated totals.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileText className="w-4 h-4 text-[#60A5FA]" />
                  Three PDF templates
                </div>
                <p className="text-xs text-blue-100/80">
                  Preview, print, download, and share crisp A4 invoices.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <WifiOff className="w-4 h-4 text-[#60A5FA]" />
                  Offline-ready cache
                </div>
                <p className="text-xs text-blue-100/80">
                  Draft and view records even when connectivity drops.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldCheck className="w-4 h-4 text-[#60A5FA]" />
                  Isolated cloud records
                </div>
                <p className="text-xs text-blue-100/80">
                  Strictly scoped to your authenticated business account.
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs text-blue-100/70">
            NOVA BILL MAKER · Secure Business Billing
          </p>
        </div>
      </div>

      {/* Sign-In Form Column */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-8">
          <div className="flex items-center gap-3 lg:hidden">
            <BrandLogo src={NOVA_DEFAULT_LOGO} size="md" />
            <span className="font-display font-bold text-lg text-[#0B1B34] dark:text-white tracking-tight">
              NOVA BILL MAKER
            </span>
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-3xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
              Sign in to your workspace
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Continue with your Google account to access your private invoices, customers, products, and financial reports.
            </p>
          </div>

          {error ? (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : null}

          <div className="space-y-4">
            <Button
              size="lg"
              variant="primary"
              className="w-full justify-center py-3 text-sm font-semibold"
              onClick={onGoogleSignIn}
              disabled={signingIn}
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1H12v2.9h5.35c-.23 1.48-1.74 4.35-5.35 4.35-3.22 0-5.85-2.66-5.85-5.95s2.63-5.95 5.85-5.95c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 3.88 14.56 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.19 0 8.63-3.65 8.63-8.79 0-.59-.06-1.04-.28-1.11z"
                />
              </svg>
              {signingIn ? 'Signing in...' : 'Continue with Google'}
            </Button>

            <p className="text-xs text-slate-500 dark:text-slate-400 text-center leading-relaxed">
              Your business profile, customer directory, and invoice ledger are stored securely in Cloud Firestore under your personal user ID. No payment card is required during free trial access.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
