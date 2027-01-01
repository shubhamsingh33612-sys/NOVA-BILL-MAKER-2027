import React from 'react';
import { Upload } from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type InvoiceTemplate,
} from '../types/models';
import { BrandLogo, Button, Field, inputClass, NOVA_DEFAULT_LOGO } from './ui/NovaPrimitives';

export function compressLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read logo image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 220;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 110000) {
          reject(new Error('Compressed logo is too large. Please pick a simpler image.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function BusinessSetupScreen({
  defaultEmail,
  defaultOwnerName,
  onSave,
  saving,
  onSignOut,
}: {
  defaultEmail: string;
  defaultOwnerName: string;
  saving: boolean;
  onSignOut: () => void;
  onSave: (data: {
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
    defaultTaxLabel: string;
    defaultTaxRate: number;
    defaultPaymentTerms: string;
    defaultNotes: string;
    pdfTemplate: InvoiceTemplate;
  }) => Promise<void>;
}) {
  const [businessName, setBusinessName] = React.useState('');
  const [ownerName, setOwnerName] = React.useState(defaultOwnerName);
  const [email, setEmail] = React.useState(defaultEmail);
  const [phone, setPhone] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [taxId, setTaxId] = React.useState('');
  const [website, setWebsite] = React.useState('');
  const [currency, setCurrency] = React.useState<CurrencyCode>('USD');
  const [invoicePrefix, setInvoicePrefix] = React.useState('INV');
  const [defaultTaxLabel, setDefaultTaxLabel] = React.useState('TAX');
  const [defaultTaxRate, setDefaultTaxRate] = React.useState('10');
  const [defaultPaymentTerms, setDefaultPaymentTerms] = React.useState(
    'Payment due within 14 days via bank transfer.',
  );
  const [defaultNotes, setDefaultNotes] = React.useState('Thank you for your business.');
  const [pdfTemplate, setPdfTemplate] = React.useState<InvoiceTemplate>('modern');
  const [logoDataUrl, setLogoDataUrl] = React.useState('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressLogoFile(file);
      setLogoDataUrl(compressed);
      setFormError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) {
      setFormError('Business name is required.');
      return;
    }
    if (!email.trim()) {
      setFormError('Business email is required.');
      return;
    }
    const parsedTax = Number(defaultTaxRate);
    if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 100) {
      setFormError('Default tax rate must be between 0 and 100.');
      return;
    }
    setFormError(null);
    await onSave({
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
      defaultTaxLabel: defaultTaxLabel.trim() || 'TAX',
      defaultTaxRate: parsedTax,
      defaultPaymentTerms: defaultPaymentTerms.trim(),
      defaultNotes: defaultNotes.trim(),
      pdfTemplate,
    });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#071120] py-10 px-4 sm:px-6">
      <div className="max-w-2xl mx-auto">
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <BrandLogo src={NOVA_DEFAULT_LOGO} size="md" />
            <div>
              <p className="font-display text-lg font-bold text-[#0B1B34] dark:text-white leading-none">
                NOVA BILL MAKER
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Business profile setup
              </p>
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onSignOut}>
            Sign out
          </Button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-700 rounded-xl p-6 sm:p-8 space-y-6"
        >
          <div>
            <h1 className="font-display text-2xl font-bold text-[#0B1B34] dark:text-white">
              Set up your business details
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              These details appear on your invoices and generated PDFs. You can update them anytime in Settings.
            </p>
          </div>

          {formError ? (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              {formError}
            </div>
          ) : null}

          <div className="flex items-center gap-4 pb-2 border-b border-[#E2E8F0] dark:border-slate-800">
            <BrandLogo src={logoDataUrl || NOVA_DEFAULT_LOGO} size="lg" />
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0B1628] text-xs font-medium text-[#0B1B34] dark:text-slate-100 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload business logo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Optional PNG or JPG, automatically resized for crisp PDF printing.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Business name" required>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Northstar Studio LLC"
                className={inputClass}
              />
            </Field>
            <Field label="Contact name">
              <input
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="Full name"
                className={inputClass}
              />
            </Field>
            <Field label="Business email" required>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Phone number">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 234-5678"
                className={inputClass}
              />
            </Field>
            <Field label="Tax ID / GST / VAT">
              <input
                type="text"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="Optional tax registration"
                className={inputClass}
              />
            </Field>
            <Field label="Website">
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Business address">
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, city, state, postal code"
              className={inputClass}
            />
          </Field>

          <div className="grid sm:grid-cols-4 gap-4 pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
            <Field label="Currency" required>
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
            <Field label="Invoice prefix" required>
              <input
                type="text"
                required
                maxLength={16}
                value={invoicePrefix}
                onChange={(e) =>
                  setInvoicePrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                }
                placeholder="INV"
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label="Tax label">
              <input
                type="text"
                maxLength={24}
                value={defaultTaxLabel}
                onChange={(e) => setDefaultTaxLabel(e.target.value)}
                placeholder="GST / VAT / TAX"
                className={inputClass}
              />
            </Field>
            <Field label="Tax rate (%)">
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(e.target.value)}
                className={`${inputClass} tabular-nums font-mono`}
              />
            </Field>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Default PDF template">
              <select
                value={pdfTemplate}
                onChange={(e) => setPdfTemplate(e.target.value as InvoiceTemplate)}
                className={inputClass}
              >
                <option value="modern">Modern (Electric Blue)</option>
                <option value="classic">Classic (Executive Navy)</option>
                <option value="minimal">Minimal (Monochrome Clean)</option>
              </select>
            </Field>
            <Field label="Default payment terms">
              <input
                type="text"
                value={defaultPaymentTerms}
                onChange={(e) => setDefaultPaymentTerms(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Default invoice notes">
            <textarea
              rows={2}
              value={defaultNotes}
              onChange={(e) => setDefaultNotes(e.target.value)}
              className={inputClass}
            />
          </Field>

          <div className="flex justify-end pt-2">
            <Button type="submit" size="lg" disabled={saving}>
              {saving ? 'Saving profile...' : 'Save & open dashboard'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
