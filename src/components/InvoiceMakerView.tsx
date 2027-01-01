import React from 'react';
import {
  Plus,
  Trash2,
  Eye,
  Save,
  Send,
  ArrowLeft,
  Download,
} from 'lucide-react';
import {
  formatMoney,
  INVOICE_TEMPLATES,
  isPremiumTemplate,
  SUPPORTED_CURRENCIES,
  type BusinessProfile,
  type CurrencyCode,
  type Customer,
  type DiscountType,
  type Invoice,
  type InvoiceItem,
  type InvoiceStatus,
  type InvoiceTemplate,
  type Product,
  type SubscriptionEntitlement,
} from '../types/models';
import { authorizePremiumFeature } from '../lib/subscription';
import {
  addDaysIsoDate,
  calculateInvoiceTotals,
  formatInvoiceNumber,
  todayIsoDate,
  type LineItemDraft,
} from '../lib/invoiceMath';
import { makeId, type SaveInvoiceInput } from '../lib/firestoreRepo';
import { downloadInvoicePdf } from '../lib/pdfGenerator';
import { Button, Field, inputClass } from './ui/NovaPrimitives';
import { InvoicePreviewSheet } from './InvoicePreviewSheet';

export function InvoiceMakerView({
  profile,
  customers,
  products,
  initialCustomer,
  editingInvoice,
  editingItems,
  entitlement,
  onOpenPlans,
  onSave,
  onCancel,
}: {
  profile: BusinessProfile;
  customers: Customer[];
  products: Product[];
  initialCustomer?: Customer | null;
  editingInvoice?: Invoice | null;
  editingItems?: InvoiceItem[];
  entitlement: SubscriptionEntitlement;
  onOpenPlans: () => void;
  onSave: (input: SaveInvoiceInput) => Promise<void>;
  onCancel: () => void;
}) {
  const isEditing = Boolean(editingInvoice);
  const autoNumber = editingInvoice
    ? editingInvoice.invoiceNumber
    : formatInvoiceNumber(profile.invoicePrefix, profile.nextInvoiceNumber);

  const [invoiceNumber] = React.useState(autoNumber);
  const [customerMode, setCustomerMode] = React.useState<'saved' | 'walk_in'>(
    editingInvoice
      ? editingInvoice.customerId === 'walk_in'
        ? 'walk_in'
        : 'saved'
      : initialCustomer
        ? 'saved'
        : customers.length > 0
          ? 'saved'
          : 'walk_in',
  );
  const [selectedCustomerId, setSelectedCustomerId] = React.useState(
    editingInvoice?.customerId && editingInvoice.customerId !== 'walk_in'
      ? editingInvoice.customerId
      : initialCustomer?.id ?? customers[0]?.id ?? '',
  );

  const [customerName, setCustomerName] = React.useState(
    editingInvoice?.customerName ?? initialCustomer?.name ?? '',
  );
  const [customerCompany, setCustomerCompany] = React.useState(
    editingInvoice?.customerCompany ?? initialCustomer?.company ?? '',
  );
  const [customerEmail, setCustomerEmail] = React.useState(
    editingInvoice?.customerEmail ?? initialCustomer?.email ?? '',
  );
  const [customerPhone, setCustomerPhone] = React.useState(
    editingInvoice?.customerPhone ?? initialCustomer?.phone ?? '',
  );
  const [customerAddress, setCustomerAddress] = React.useState(
    editingInvoice?.customerAddress ?? initialCustomer?.address ?? '',
  );
  const [customerTaxId, setCustomerTaxId] = React.useState(
    editingInvoice?.customerTaxId ?? initialCustomer?.taxId ?? '',
  );

  const [issueDate, setIssueDate] = React.useState(
    editingInvoice?.issueDate ?? todayIsoDate(),
  );
  const [dueDate, setDueDate] = React.useState(
    editingInvoice?.dueDate ?? addDaysIsoDate(todayIsoDate(), 14),
  );
  const [currency, setCurrency] = React.useState<CurrencyCode>(
    editingInvoice?.currency ?? profile.currency,
  );
  const [discountType, setDiscountType] = React.useState<DiscountType>(
    editingInvoice?.discountType ?? 'percent',
  );
  const [discountValue, setDiscountValue] = React.useState(
    String(editingInvoice?.discountValue ?? 0),
  );
  const [taxLabel, setTaxLabel] = React.useState(
    editingInvoice?.taxLabel ?? profile.defaultTaxLabel ?? 'TAX',
  );
  const [taxRate, setTaxRate] = React.useState(
    String(editingInvoice?.taxRate ?? profile.defaultTaxRate ?? 0),
  );
  const [amountPaid, setAmountPaid] = React.useState(
    String(editingInvoice?.amountPaid ?? 0),
  );
  const [notes, setNotes] = React.useState(
    editingInvoice?.notes ?? profile.defaultNotes ?? '',
  );
  const [paymentTerms, setPaymentTerms] = React.useState(
    editingInvoice?.paymentTerms ?? profile.defaultPaymentTerms ?? '',
  );
  const initialTemplate: InvoiceTemplate = (() => {
    if (editingInvoice?.template) return editingInvoice.template;
    if (profile.pdfTemplate && (!isPremiumTemplate(profile.pdfTemplate) || entitlement.isPremium)) {
      return profile.pdfTemplate;
    }
    return 'modern';
  })();
  const [template, setTemplate] = React.useState<InvoiceTemplate>(initialTemplate);

  const [items, setItems] = React.useState<LineItemDraft[]>(() => {
    if (editingItems && editingItems.length > 0) {
      return editingItems.map((it) => ({
        id: it.id,
        productId: it.productId,
        name: it.name,
        description: it.description,
        quantity: it.quantity,
        unit: it.unit,
        unitPrice: it.unitPrice,
      }));
    }
    return [
      {
        id: makeId('item'),
        name: '',
        description: '',
        quantity: 1,
        unit: 'unit',
        unitPrice: 0,
      },
    ];
  });

  const [mobilePane, setMobilePane] = React.useState<'edit' | 'preview'>('edit');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Sync saved customer details when dropdown changes
  React.useEffect(() => {
    if (customerMode !== 'saved') return;
    const found = customers.find((c) => c.id === selectedCustomerId);
    if (found) {
      setCustomerName(found.name);
      setCustomerCompany(found.company ?? '');
      setCustomerEmail(found.email);
      setCustomerPhone(found.phone ?? '');
      setCustomerAddress(found.address ?? '');
      setCustomerTaxId(found.taxId ?? '');
    }
  }, [customerMode, selectedCustomerId, customers]);

  const parsedDiscountVal = Math.max(0, Number(discountValue) || 0);
  const parsedTaxRate = Math.min(100, Math.max(0, Number(taxRate) || 0));
  const parsedAmountPaid = Math.max(0, Number(amountPaid) || 0);

  const totals = React.useMemo(
    () =>
      calculateInvoiceTotals(
        items,
        discountType,
        parsedDiscountVal,
        parsedTaxRate,
        parsedAmountPaid,
      ),
    [items, discountType, parsedDiscountVal, parsedTaxRate, parsedAmountPaid],
  );

  const addLineItem = () => {
    setItems((prev) => [
      ...prev,
      {
        id: makeId('item'),
        name: '',
        description: '',
        quantity: 1,
        unit: 'unit',
        unitPrice: 0,
      },
    ]);
  };

  const insertProduct = (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    setItems((prev) => {
      const hasSingleEmpty =
        prev.length === 1 && !prev[0].name.trim() && prev[0].unitPrice === 0;
      const newItem: LineItemDraft = {
        id: makeId('item'),
        productId: product.id,
        name: product.name,
        description: product.description ?? '',
        quantity: 1,
        unit: product.unit,
        unitPrice: product.unitPrice,
      };
      return hasSingleEmpty ? [newItem] : [...prev, newItem];
    });
  };

  const updateItem = (id: string, patch: Partial<LineItemDraft>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((it) => it.id !== id)));
  };

  const previewInvoice: Invoice = {
    id: editingInvoice?.id ?? 'preview',
    ownerId: profile.ownerId,
    invoiceNumber,
    customerId: customerMode === 'saved' ? selectedCustomerId || 'walk_in' : 'walk_in',
    customerName: customerName.trim() || 'Customer Name',
    customerCompany,
    customerEmail,
    customerPhone,
    customerAddress,
    customerTaxId,
    issueDate,
    dueDate,
    status: editingInvoice?.status ?? 'draft',
    currency,
    subtotal: totals.subtotal,
    discountType,
    discountValue: discountType === 'percent' ? Math.min(100, parsedDiscountVal) : parsedDiscountVal,
    discountAmount: totals.discountAmount,
    taxLabel: taxLabel || 'TAX',
    taxRate: parsedTaxRate,
    taxAmount: totals.taxAmount,
    total: totals.total,
    amountPaid: Math.min(totals.total, parsedAmountPaid),
    notes,
    paymentTerms,
    template,
    itemsCount: items.length,
    itemsSummary: items.map((i) => i.name).filter(Boolean).join(', '),
  };

  const previewItems: InvoiceItem[] = items.map((it, idx) => ({
    id: it.id,
    ownerId: profile.ownerId,
    productId: it.productId,
    name: it.name || 'Line item',
    description: it.description,
    quantity: Math.max(0, Number(it.quantity) || 0),
    unit: it.unit,
    unitPrice: Math.max(0, Number(it.unitPrice) || 0),
    lineTotal: totals.lineTotals[idx] ?? 0,
    sortOrder: idx,
  }));

  const handlePersist = async (status: InvoiceStatus) => {
    const finalCustomerName = customerName.trim();
    if (!finalCustomerName) {
      setError('Please select a saved customer or enter a customer name.');
      return;
    }
    const validItems = items.filter((it) => it.name.trim().length > 0);
    if (validItems.length === 0) {
      setError('Add at least one line item with a name.');
      return;
    }
    if (validItems.some((it) => !Number.isFinite(it.quantity) || it.quantity <= 0)) {
      setError('Every line item quantity must be greater than 0.');
      return;
    }
    if (validItems.some((it) => !Number.isFinite(it.unitPrice) || it.unitPrice < 0)) {
      setError('Unit prices cannot be negative.');
      return;
    }
    if (dueDate < issueDate) {
      setError('Due date cannot be earlier than the invoice issue date.');
      return;
    }
    if (discountType === 'percent' && parsedDiscountVal > 100) {
      setError('Percentage discount cannot exceed 100%.');
      return;
    }
    if (discountType === 'fixed' && parsedDiscountVal > totals.subtotal + 0.01) {
      setError('Fixed discount cannot exceed the invoice subtotal.');
      return;
    }

    const effectiveStatus: InvoiceStatus =
      status === 'sent' && totals.total > 0 && parsedAmountPaid >= totals.total - 0.01
        ? 'paid'
        : status;

    const keepingExistingTemplate = Boolean(editingInvoice && editingInvoice.template === template);
    if (isPremiumTemplate(template) && !keepingExistingTemplate) {
      if (!entitlement.isPremium) {
        setError('Premium templates require an active Premium subscription. Switch to a Free template or upgrade in Plans.');
        return;
      }
      setSaving(true);
      setError(null);
      try {
        const authCheck = await authorizePremiumFeature('premium_templates');
        if (!authCheck.authorized) {
          setError(authCheck.message || 'Premium template authorization failed.');
          setSaving(false);
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to verify Premium subscription.');
        setSaving(false);
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        existingInvoiceId: editingInvoice?.id,
        invoiceNumber,
        nextInvoiceNumberAfterCreate: isEditing
          ? undefined
          : profile.nextInvoiceNumber + 1,
        customerId:
          customerMode === 'saved' && selectedCustomerId
            ? selectedCustomerId
            : 'walk_in',
        customerName: finalCustomerName,
        customerCompany,
        customerEmail,
        customerPhone,
        customerAddress,
        customerTaxId,
        issueDate,
        dueDate,
        status: effectiveStatus,
        currency,
        discountType,
        discountValue:
          discountType === 'percent'
            ? Math.min(100, parsedDiscountVal)
            : Math.min(totals.subtotal, parsedDiscountVal),
        taxLabel: taxLabel.trim() || 'TAX',
        taxRate: parsedTaxRate,
        amountPaid:
          effectiveStatus === 'paid'
            ? totals.total
            : Math.min(totals.total, parsedAmountPaid),
        notes,
        paymentTerms,
        template,
        items: validItems,
        previousItemIds: editingItems?.map((it) => it.id),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            aria-label="Back to invoices"
            className="p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0F1E36] text-slate-600 dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
              {isEditing ? `Edit ${invoiceNumber}` : `New invoice ${invoiceNumber}`}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto-calculated totals verified on save
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadInvoicePdf(previewInvoice, previewItems, profile)}
          >
            <Download className="w-4 h-4" />
            PDF
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => void handlePersist('draft')}
          >
            <Save className="w-4 h-4" />
            Save draft
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={saving}
            onClick={() => void handlePersist('sent')}
          >
            <Send className="w-4 h-4" />
            {saving ? 'Saving...' : isEditing ? 'Update & issue' : 'Save & issue'}
          </Button>
        </div>
      </div>

      {/* Mobile Edit / Preview Switch */}
      <div className="xl:hidden flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0F1E36] rounded-lg w-fit border border-transparent dark:border-slate-800">
        <button
          type="button"
          onClick={() => setMobilePane('edit')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            mobilePane === 'edit'
              ? 'bg-white dark:bg-[#2563EB] text-[#0B1B34] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          Editor
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('preview')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
            mobilePane === 'preview'
              ? 'bg-white dark:bg-[#2563EB] text-[#0B1B34] dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Live preview
        </button>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      ) : null}

      <div className="grid xl:grid-cols-12 gap-6 items-start">
        {/* Form Pane */}
        <div
          className={`xl:col-span-6 space-y-5 ${
            mobilePane === 'preview' ? 'hidden xl:block' : 'block'
          }`}
        >
          {/* Customer Details */}
          <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#0B1B34] dark:text-white">
                Customer details
              </h2>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-[#0B1628] rounded-md">
                <button
                  type="button"
                  onClick={() => setCustomerMode('saved')}
                  disabled={customers.length === 0}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer disabled:opacity-40 ${
                    customerMode === 'saved'
                      ? 'bg-white dark:bg-[#2563EB] text-[#0B1B34] dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Saved
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerMode('walk_in')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    customerMode === 'walk_in'
                      ? 'bg-white dark:bg-[#2563EB] text-[#0B1B34] dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Custom
                </button>
              </div>
            </div>

            {customerMode === 'saved' && customers.length > 0 ? (
              <Field label="Select customer" required>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className={inputClass}
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.company ? ` — ${c.company}` : ''}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Customer name" required>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full name"
                    className={inputClass}
                  />
                </Field>
                <Field label="Company">
                  <input
                    type="text"
                    value={customerCompany}
                    onChange={(e) => setCustomerCompany(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </Field>
                <Field label="Email">
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="billing@client.com"
                    className={inputClass}
                  />
                </Field>
                <Field label="Phone">
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </Field>
              </div>
            )}
          </section>

          {/* Dates, Currency & Template */}
          <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-sm font-bold text-[#0B1B34] dark:text-white">
              Schedule &amp; format
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Issue date" required>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </Field>
              <Field label="Due date" required>
                <input
                  type="date"
                  value={dueDate}
                  min={issueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Quick due:</span>
              {[7, 14, 30, 60].map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setDueDate(addDaysIsoDate(issueDate, days))}
                  className="px-2.5 py-1 rounded-md border border-[#E2E8F0] dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 cursor-pointer"
                >
                  Net {days}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-3 pt-1">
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
              <Field label="PDF template">
                <select
                  value={template}
                  onChange={(e) => setTemplate(e.target.value as InvoiceTemplate)}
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
                      const canKeep = editingInvoice?.template === t.id;
                      const locked = !entitlement.isPremium && !canKeep;
                      return (
                        <option key={t.id} value={t.id} disabled={locked}>
                          {t.name}
                          {locked ? ' (Premium)' : canKeep && !entitlement.isPremium ? ' (Current)' : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                </select>
                {!entitlement.isPremium ? (
                  <button
                    type="button"
                    onClick={onOpenPlans}
                    className="mt-1.5 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer text-left"
                  >
                    Unlock 3 Premium PDF templates in Plans →
                  </button>
                ) : null}
              </Field>
            </div>
          </section>

          {/* Line Items */}
          <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[#0B1B34] dark:text-white">
                Products &amp; services
              </h2>
              {products.length > 0 ? (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      insertProduct(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  aria-label="Insert saved product"
                  className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#0B1628] px-3 py-1.5 text-xs text-[#0B1B34] dark:text-slate-100 cursor-pointer"
                >
                  <option value="">+ Insert from catalog</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatMoney(p.unitPrice, currency)}/{p.unit})
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            <div className="space-y-4 divide-y divide-[#E2E8F0] dark:divide-slate-800">
              {items.map((item, index) => (
                <div key={item.id} className={index > 0 ? 'pt-4 space-y-3' : 'space-y-3'}>
                  <div className="flex items-start gap-2">
                    <div className="flex-1 grid sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => updateItem(item.id, { name: e.target.value })}
                        placeholder="Item or service name"
                        className={inputClass}
                      />
                      <input
                        type="text"
                        value={item.description ?? ''}
                        onChange={(e) => updateItem(item.id, { description: e.target.value })}
                        placeholder="Description (optional)"
                        className={inputClass}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      disabled={items.length <= 1}
                      aria-label="Remove line item"
                      className="p-2.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/60 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 items-end">
                    <Field label="Qty">
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(item.id, { quantity: Number(e.target.value) || 0 })
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </Field>
                    <Field label="Unit">
                      <input
                        type="text"
                        value={item.unit ?? ''}
                        onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                        placeholder="unit"
                        className={inputClass}
                      />
                    </Field>
                    <Field label="Unit price">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={item.unitPrice}
                        onChange={(e) =>
                          updateItem(item.id, { unitPrice: Number(e.target.value) || 0 })
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </Field>
                    <div className="col-span-3 sm:col-span-1 text-right pb-2.5">
                      <span className="text-xs text-slate-500 dark:text-slate-400 sm:hidden mr-2">
                        Line total:
                      </span>
                      <span className="font-mono tabular-nums text-sm font-semibold text-[#0B1B34] dark:text-white">
                        {formatMoney(totals.lineTotals[index] ?? 0, currency)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <Button variant="outline" size="sm" onClick={addLineItem}>
              <Plus className="w-4 h-4" />
              Add line item
            </Button>
          </section>

          {/* Discounts, Tax & Payments */}
          <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-sm font-bold text-[#0B1B34] dark:text-white">
              Discount, tax &amp; payment
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Discount type">
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                  className={inputClass}
                >
                  <option value="percent">Percentage (%)</option>
                  <option value="fixed">Fixed amount ({currency})</option>
                </select>
              </Field>
              <Field label={discountType === 'percent' ? 'Discount (%)' : `Discount (${currency})`}>
                <input
                  type="number"
                  min={0}
                  max={discountType === 'percent' ? 100 : undefined}
                  step="0.01"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
              <Field label="Tax label">
                <input
                  type="text"
                  value={taxLabel}
                  onChange={(e) => setTaxLabel(e.target.value)}
                  placeholder="TAX / GST / VAT"
                  className={inputClass}
                />
              </Field>
              <Field label="Tax rate (%)">
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </Field>
            </div>
            <Field label={`Amount already paid (${currency})`} hint={`Grand total: ${formatMoney(totals.total, currency)}`}>
              <input
                type="number"
                min={0}
                max={totals.total}
                step="0.01"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-[#E2E8F0] dark:border-slate-800">
              <Field label="Notes">
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Payment terms">
                <textarea
                  rows={2}
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
          </section>
        </div>

        {/* Live Preview Pane */}
        <div
          className={`xl:col-span-6 xl:sticky xl:top-20 ${
            mobilePane === 'edit' ? 'hidden xl:block' : 'block'
          }`}
        >
          <InvoicePreviewSheet
            invoice={previewInvoice}
            items={previewItems}
            profile={profile}
          />
        </div>
      </div>
    </div>
  );
}
