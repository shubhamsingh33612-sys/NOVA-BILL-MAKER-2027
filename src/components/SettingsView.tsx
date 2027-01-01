import React from 'react';
import { Upload, Download, Sun, Moon, ShieldCheck, ArrowRight } from 'lucide-react';
import {
  INVOICE_TEMPLATES,
  isPremiumTemplate,
  SUPPORTED_CURRENCIES,
  type BusinessProfile,
  type CurrencyCode,
  type Customer,
  type Invoice,
  type InvoiceTemplate,
  type Product,
  type SubscriptionEntitlement,
  type ThemeMode,
} from '../types/models';
import { formatEntitlementStateLabel } from '../lib/subscription';
import { compressLogoFile } from './BusinessSetupScreen';
import { BrandLogo, Button, Field, inputClass, NOVA_DEFAULT_LOGO } from './ui/NovaPrimitives';

export function SettingsView({
  profile,
  customers,
  products,
  invoices,
  entitlement,
  onOpenPlans,
  onUpdate,
  onExportBackup,
  onRestoreBackup,
  onSignOut,
}: {
  profile: BusinessProfile;
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  entitlement: SubscriptionEntitlement;
  onOpenPlans: () => void;
  onUpdate: (updates: Partial<{
    businessName: string;
    ownerName: string;
    email: string;
    phone: string;
    address: string;
    taxId: string;
    website: string;
    logoDataUrl: string;
    currency: CurrencyCode;
    invoicePrefix: string;
    nextInvoiceNumber: number;
    defaultTaxLabel: string;
    defaultTaxRate: number;
    defaultPaymentTerms: string;
    defaultNotes: string;
    themeMode: ThemeMode;
    pdfTemplate: InvoiceTemplate;
  }>) => Promise<void>;
  onExportBackup: () => Promise<void>;
  onRestoreBackup: (jsonText: string) => Promise<string>;
  onSignOut: () => void;
}) {
  const [businessName, setBusinessName] = React.useState(profile.businessName);
  const [ownerName, setOwnerName] = React.useState(profile.ownerName ?? '');
  const [email, setEmail] = React.useState(profile.email);
  const [phone, setPhone] = React.useState(profile.phone ?? '');
  const [address, setAddress] = React.useState(profile.address ?? '');
  const [taxId, setTaxId] = React.useState(profile.taxId ?? '');
  const [website, setWebsite] = React.useState(profile.website ?? '');
  const [logoDataUrl, setLogoDataUrl] = React.useState(profile.logoDataUrl ?? '');
  const [currency, setCurrency] = React.useState<CurrencyCode>(profile.currency);
  const [invoicePrefix, setInvoicePrefix] = React.useState(profile.invoicePrefix);
  const [nextInvoiceNumber, setNextInvoiceNumber] = React.useState(
    String(profile.nextInvoiceNumber),
  );
  const [defaultTaxLabel, setDefaultTaxLabel] = React.useState(profile.defaultTaxLabel);
  const [defaultTaxRate, setDefaultTaxRate] = React.useState(String(profile.defaultTaxRate));
  const [defaultPaymentTerms, setDefaultPaymentTerms] = React.useState(
    profile.defaultPaymentTerms ?? '',
  );
  const [defaultNotes, setDefaultNotes] = React.useState(profile.defaultNotes ?? '');
  const [themeMode, setThemeMode] = React.useState<ThemeMode>(profile.themeMode);
  const [pdfTemplate, setPdfTemplate] = React.useState<InvoiceTemplate>(profile.pdfTemplate);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressLogoFile(file);
      setLogoDataUrl(compressed);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedSeq = Number(nextInvoiceNumber);
    const parsedTax = Number(defaultTaxRate);
    if (!businessName.trim()) {
      setError('Business name is required.');
      return;
    }
    if (!Number.isFinite(parsedSeq) || parsedSeq < 1) {
      setError('Next invoice number must be at least 1.');
      return;
    }
    if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 100) {
      setError('Default tax rate must be between 0 and 100.');
      return;
    }
    if (
      isPremiumTemplate(pdfTemplate) &&
      pdfTemplate !== profile.pdfTemplate &&
      !entitlement.isPremium
    ) {
      setError('Premium default templates require an active Premium subscription.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onUpdate({
        businessName: businessName.trim(),
        ownerName: ownerName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        taxId: taxId.trim(),
        website: website.trim(),
        logoDataUrl,
        currency,
        invoicePrefix: invoicePrefix.trim().toUpperCase() || 'INV',
        nextInvoiceNumber: Math.floor(parsedSeq),
        defaultTaxLabel: defaultTaxLabel.trim() || 'TAX',
        defaultTaxRate: parsedTax,
        defaultPaymentTerms: defaultPaymentTerms.trim(),
        defaultNotes: defaultNotes.trim(),
        themeMode,
        pdfTemplate,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const [backingUp, setBackingUp] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const [backupMessage, setBackupMessage] = React.useState<string | null>(null);
  const [backupError, setBackupError] = React.useState<string | null>(null);

  const handleExportBackup = async () => {
    setBackingUp(true);
    setBackupError(null);
    setBackupMessage(null);
    try {
      await onExportBackup();
      setBackupMessage('Full workspace backup (including invoice line items) downloaded.');
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoring(true);
    setBackupError(null);
    setBackupMessage(null);
    try {
      const text = await file.text();
      const summary = await onRestoreBackup(text);
      setBackupMessage(summary);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Backup restore failed.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
            Settings
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Business profile, currency, tax rules, numbering, theme, backup, and plan status
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onSignOut}>
          Sign out
        </Button>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {error ? (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        ) : null}

        {/* Business Profile */}
        <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-base font-bold text-[#0B1B34] dark:text-white">
            Business profile
          </h2>

          <div className="flex items-center gap-4 pb-4 border-b border-[#E2E8F0] dark:border-slate-800">
            <BrandLogo src={logoDataUrl || NOVA_DEFAULT_LOGO} size="lg" />
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0B1628] text-xs font-medium text-[#0B1B34] dark:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Change logo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {logoDataUrl ? (
                <Button variant="ghost" size="sm" onClick={() => setLogoDataUrl('')}>
                  Remove
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Business name" required>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Owner / contact name">
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Email" required>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Phone">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Tax ID / GST / VAT">
              <input
                type="text"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Website">
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Address">
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={inputClass}
            />
          </Field>
        </section>

        {/* Currency, Numbering, Tax & Defaults */}
        <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 space-y-5">
          <h2 className="font-display text-base font-bold text-[#0B1B34] dark:text-white">
            Billing defaults
          </h2>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Currency">
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className={inputClass}
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Invoice prefix">
              <input
                type="text"
                maxLength={16}
                value={invoicePrefix}
                onChange={(e) =>
                  setInvoicePrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                }
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label="Next sequence number">
              <input
                type="number"
                min={1}
                value={nextInvoiceNumber}
                onChange={(e) => setNextInvoiceNumber(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Default tax label">
              <input
                type="text"
                maxLength={24}
                value={defaultTaxLabel}
                onChange={(e) => setDefaultTaxLabel(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Default tax rate (%)">
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Default PDF template">
              <select
                value={pdfTemplate}
                onChange={(e) => setPdfTemplate(e.target.value as InvoiceTemplate)}
                className={inputClass}
              >
                <optgroup label="Free templates">
                  {INVOICE_TEMPLATES.filter((t) => t.edition === 'free').map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Premium templates">
                  {INVOICE_TEMPLATES.filter((t) => t.edition === 'premium').map((t) => {
                    const locked = !entitlement.isPremium && profile.pdfTemplate !== t.id;
                    return (
                      <option key={t.id} value={t.id} disabled={locked}>
                        {t.name}
                        {locked ? ' (Premium)' : ''}
                      </option>
                    );
                  })}
                </optgroup>
              </select>
            </Field>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Default payment terms">
              <textarea
                rows={2}
                value={defaultPaymentTerms}
                onChange={(e) => setDefaultPaymentTerms(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Default invoice notes">
              <textarea
                rows={2}
                value={defaultNotes}
                onChange={(e) => setDefaultNotes(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="pt-2 border-t border-[#E2E8F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#0B1B34] dark:text-white">
                Appearance theme
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Switch between light Aura White and dark Navy workspace
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B1628] rounded-lg">
              <button
                type="button"
                onClick={() => setThemeMode('light')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  themeMode === 'light'
                    ? 'bg-white text-[#0B1B34] shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Light
              </button>
              <button
                type="button"
                onClick={() => setThemeMode('dark')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  themeMode === 'dark'
                    ? 'bg-[#2563EB] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Dark
              </button>
            </div>
          </div>
        </section>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={saving}>
            {saving ? 'Saving settings...' : 'Save settings'}
          </Button>
        </div>
      </form>

      {/* Backup & Restore */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B1B34] dark:text-white">
              Data backup &amp; restore
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Download or restore a JSON snapshot of your {customers.length} customers, {products.length} products, and {invoices.length} invoices (including line items). Existing records are never overwritten.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={backingUp || restoring}
              onClick={() => void handleExportBackup()}
            >
              <Download className="w-4 h-4" />
              {backingUp ? 'Exporting...' : 'Download backup JSON'}
            </Button>
            <label
              className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors px-4 py-2 text-sm min-h-[40px] border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0F1E36] text-[#0B1B34] dark:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 ${
                restoring || backingUp ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
              }`}
            >
              <Upload className="w-4 h-4" />
              {restoring ? 'Restoring...' : 'Restore JSON'}
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleRestoreFile(e)}
                className="hidden"
              />
            </label>
          </div>
        </div>
        {backupError ? (
          <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs text-red-700 dark:text-red-300">
            {backupError}
          </div>
        ) : null}
        {backupMessage ? (
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
            {backupMessage}
          </div>
        ) : null}
      </section>

      {/* Free & Premium Edition Summary */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-[#0B1B34] dark:text-white">
              Edition &amp; subscription
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Current edition:{' '}
              <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                {entitlement.isPremium ? 'Premium Edition' : 'Free Edition'}
              </span>
              {' · '}
              {formatEntitlementStateLabel(entitlement)}
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={onOpenPlans}>
            Open plans &amp; comparison
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
        <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-3 border-t border-[#E2E8F0] dark:border-slate-800">
          <ShieldCheck className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
          <p>
            Subscription status is verified on the server. Payments are never simulated, and your existing business data remains accessible if Premium expires or is cancelled.
          </p>
        </div>
      </section>
    </div>
  );
}
