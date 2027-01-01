import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode =
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'INR'
  | 'CAD'
  | 'AUD'
  | 'JPY'
  | 'SGD'
  | 'AED';

export type FreeInvoiceTemplate = 'modern' | 'classic' | 'minimal';
export type PremiumInvoiceTemplate = 'executive' | 'aura' | 'corporate';
export type InvoiceTemplate = FreeInvoiceTemplate | PremiumInvoiceTemplate;

export const FREE_TEMPLATES: FreeInvoiceTemplate[] = ['modern', 'classic', 'minimal'];
export const PREMIUM_TEMPLATES: PremiumInvoiceTemplate[] = ['executive', 'aura', 'corporate'];

export interface TemplateMeta {
  id: InvoiceTemplate;
  name: string;
  edition: 'free' | 'premium';
  description: string;
  accentHex: string;
}

export const INVOICE_TEMPLATES: TemplateMeta[] = [
  {
    id: 'modern',
    name: 'Modern',
    edition: 'free',
    description: 'Electric Blue top bar and crisp soft-surface summary',
    accentHex: '#2563EB',
  },
  {
    id: 'classic',
    name: 'Classic',
    edition: 'free',
    description: 'Structured navy masthead with dark table header',
    accentHex: '#0B1B34',
  },
  {
    id: 'minimal',
    name: 'Minimal',
    edition: 'free',
    description: 'Clean hairline layout built for quick readability',
    accentHex: '#334155',
  },
  {
    id: 'executive',
    name: 'Executive Suite',
    edition: 'premium',
    description: 'Full navy header band, Electric Blue totals box, signature block',
    accentHex: '#1D4ED8',
  },
  {
    id: 'aura',
    name: 'Aura Fusion',
    edition: 'premium',
    description: 'Light Blue #60A5FA geometric header wash with split summary card',
    accentHex: '#60A5FA',
  },
  {
    id: 'corporate',
    name: 'Corporate Ledger',
    edition: 'premium',
    description: 'Bordered ledger grid with structured tax and remittance block',
    accentHex: '#2563EB',
  },
];

export function isPremiumTemplate(template: InvoiceTemplate): boolean {
  return PREMIUM_TEMPLATES.includes(template as PremiumInvoiceTemplate);
}

export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue' | 'cancelled';

export type DiscountType = 'percent' | 'fixed';

export type SubscriptionPlan = 'trial' | 'starter' | 'pro';

export type AppEdition = 'free' | 'premium';

export type EntitlementStatus = 'active' | 'expired' | 'cancelled';

export type BillingProvider = 'none' | 'google_play' | 'stripe' | 'razorpay';

export interface SubscriptionEntitlement {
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
  paymentMode?: 'test' | 'live' | 'unconfigured';
  availableProviders: {
    razorpay: boolean;
    googlePlay: boolean;
    stripe: boolean;
  };
  source: 'server' | 'fallback';
}

export interface BillingTransaction {
  id: string;
  ownerId: string;
  provider: Exclude<BillingProvider, 'none'>;
  productId: string;
  cycle: 'monthly' | 'yearly';
  referenceId: string;
  orderId?: string;
  amountInr: number;
  amountMinor: number;
  currency: 'INR';
  status: 'verified' | 'pending' | 'failed' | 'refunded';
  mode: 'test' | 'live';
  createdAt: string;
}

export interface CloudBackupRecord {
  id: string;
  ownerId: string;
  label: string;
  deviceLabel: string;
  checksumSha256: string;
  customersCount: number;
  productsCount: number;
  invoicesCount: number;
  payloadSizeBytes: number;
  payloadJson: string;
  createdAt?: Timestamp | null;
}

export interface SupportTicket {
  id: string;
  ownerId: string;
  subject: string;
  category: 'billing' | 'templates' | 'sync' | 'technical' | 'general';
  priority: 'normal' | 'priority';
  message: string;
  status: 'open';
  createdAt?: Timestamp | null;
}

export type ThemeMode = 'light' | 'dark';

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  label: string;
  locale: string;
}

export const SUPPORTED_CURRENCIES: CurrencyMeta[] = [
  { code: 'USD', symbol: '$', label: 'US Dollar', locale: 'en-US' },
  { code: 'EUR', symbol: '€', label: 'Euro', locale: 'de-DE' },
  { code: 'GBP', symbol: '£', label: 'British Pound', locale: 'en-GB' },
  { code: 'INR', symbol: '₹', label: 'Indian Rupee', locale: 'en-IN' },
  { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar', locale: 'en-CA' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar', locale: 'en-AU' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen', locale: 'ja-JP' },
  { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar', locale: 'en-SG' },
  { code: 'AED', symbol: 'AED', label: 'UAE Dirham', locale: 'en-AE' },
];

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyMeta> = SUPPORTED_CURRENCIES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<CurrencyCode, CurrencyMeta>,
);

export function formatMoney(amount: number, currency: CurrencyCode = 'USD'): string {
  const meta = CURRENCY_MAP[currency] ?? CURRENCY_MAP.USD;
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat(meta.locale, {
      style: 'currency',
      currency: meta.code,
      minimumFractionDigits: meta.code === 'JPY' ? 0 : 2,
      maximumFractionDigits: meta.code === 'JPY' ? 0 : 2,
    }).format(safe);
  } catch {
    return `${meta.symbol}${safe.toFixed(2)}`;
  }
}

export interface BusinessProfile {
  ownerId: string;
  businessName: string;
  ownerName?: string;
  email: string;
  phone?: string;
  address?: string;
  taxId?: string;
  website?: string;
  logoDataUrl?: string;
  currency: CurrencyCode;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  defaultTaxLabel: string;
  defaultTaxRate: number;
  defaultPaymentTerms?: string;
  defaultNotes?: string;
  themeMode: ThemeMode;
  pdfTemplate: InvoiceTemplate;
  subscriptionPlan: SubscriptionPlan;
  trialEndsAt?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  company?: string;
  email: string;
  phone?: string;
  address?: string;
  taxId?: string;
  notes?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  sku?: string;
  unitPrice: number;
  unit: string;
  defaultTaxRate: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface InvoiceItem {
  id: string;
  ownerId: string;
  productId?: string;
  name: string;
  description?: string;
  quantity: number;
  unit?: string;
  unitPrice: number;
  lineTotal: number;
  sortOrder: number;
}

export interface Invoice {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerCompany?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerTaxId?: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  status: InvoiceStatus;
  currency: CurrencyCode;
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  taxLabel: string;
  taxRate: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  notes?: string;
  paymentTerms?: string;
  template: InvoiceTemplate;
  itemsCount: number;
  itemsSummary: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type AppRoute =
  | 'dashboard'
  | 'invoices'
  | 'create-invoice'
  | 'customers'
  | 'products'
  | 'reports'
  | 'plans'
  | 'settings';
