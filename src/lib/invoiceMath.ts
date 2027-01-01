import { z } from 'zod';
import type { DiscountType, Invoice, InvoiceItem, InvoiceStatus } from '../types/models';

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export function formatInvoiceNumber(prefix: string, sequence: number): string {
  const safePrefix = (prefix || 'INV')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 16) || 'INV';
  const padded = String(Math.max(1, Math.floor(sequence))).padStart(4, '0');
  return `${safePrefix}-${padded}`.slice(0, 40);
}

export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysIsoDate(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export interface LineItemDraft {
  id: string;
  productId?: string;
  name: string;
  description?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
}

export interface CalculatedTotals {
  lineTotals: number[];
  subtotal: number;
  discountAmount: number;
  taxableBase: number;
  taxAmount: number;
  total: number;
  balanceDue: number;
}

export const lineItemSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().trim().min(1, 'Item name is required').max(120),
  description: z.string().max(300).optional(),
  quantity: z.number().positive('Quantity must be greater than 0').max(1_000_000),
  unit: z.string().max(24).optional(),
  unitPrice: z.number().min(0, 'Unit price cannot be negative').max(100_000_000),
});

export function calculateInvoiceTotals(
  items: LineItemDraft[],
  discountType: DiscountType,
  discountValue: number,
  taxRate: number,
  amountPaid = 0,
): CalculatedTotals {
  const safeDiscountVal = Math.max(0, Number.isFinite(discountValue) ? discountValue : 0);
  const safeTaxRate = Math.min(100, Math.max(0, Number.isFinite(taxRate) ? taxRate : 0));

  const lineTotals = items.map((item) => {
    const qty = Math.max(0, Number.isFinite(item.quantity) ? item.quantity : 0);
    const price = Math.max(0, Number.isFinite(item.unitPrice) ? item.unitPrice : 0);
    return roundCurrency(qty * price);
  });

  const subtotal = roundCurrency(lineTotals.reduce((sum, line) => sum + line, 0));

  let discountAmount = 0;
  if (discountType === 'percent') {
    const clampedPct = Math.min(100, safeDiscountVal);
    discountAmount = roundCurrency((subtotal * clampedPct) / 100);
  } else {
    discountAmount = roundCurrency(Math.min(subtotal, safeDiscountVal));
  }

  const taxableBase = roundCurrency(Math.max(0, subtotal - discountAmount));
  const taxAmount = roundCurrency((taxableBase * safeTaxRate) / 100);
  const total = roundCurrency(taxableBase + taxAmount);
  const safePaid = roundCurrency(Math.min(total, Math.max(0, Number.isFinite(amountPaid) ? amountPaid : 0)));
  const balanceDue = roundCurrency(Math.max(0, total - safePaid));

  return {
    lineTotals,
    subtotal,
    discountAmount,
    taxableBase,
    taxAmount,
    total,
    balanceDue,
  };
}

export function deriveEffectiveStatus(invoice: Pick<Invoice, 'status' | 'dueDate' | 'total' | 'amountPaid'>): InvoiceStatus {
  if (invoice.status === 'cancelled' || invoice.status === 'paid' || invoice.status === 'draft') {
    return invoice.status;
  }
  const balance = roundCurrency(invoice.total - invoice.amountPaid);
  if (balance <= 0.01) return 'paid';
  if (invoice.dueDate && invoice.dueDate < todayIsoDate()) {
    return 'overdue';
  }
  return invoice.status;
}

export function summarizeItems(items: Pick<InvoiceItem, 'name'>[]): string {
  const names = items.map((i) => i.name.trim()).filter(Boolean);
  if (names.length === 0) return 'Service line item';
  const joined = names.slice(0, 3).join(', ');
  const suffix = names.length > 3 ? ` +${names.length - 3} more` : '';
  return `${joined}${suffix}`.slice(0, 240);
}

export function invoicesToCsv(invoices: Invoice[]): string {
  const headers = [
    'Invoice Number',
    'Customer',
    'Company',
    'Issue Date',
    'Due Date',
    'Status',
    'Currency',
    'Subtotal',
    'Discount',
    'Tax',
    'Total',
    'Amount Paid',
    'Balance Due',
  ];

  const escape = (val: string | number | undefined) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = invoices.map((inv) => {
    const effectiveStatus = deriveEffectiveStatus(inv);
    const balance = roundCurrency(Math.max(0, inv.total - inv.amountPaid));
    return [
      inv.invoiceNumber,
      inv.customerName,
      inv.customerCompany ?? '',
      inv.issueDate,
      inv.dueDate,
      effectiveStatus,
      inv.currency,
      inv.subtotal.toFixed(2),
      inv.discountAmount.toFixed(2),
      inv.taxAmount.toFixed(2),
      inv.total.toFixed(2),
      inv.amountPaid.toFixed(2),
      balance.toFixed(2),
    ]
      .map(escape)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}
