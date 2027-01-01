import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  addDaysIsoDate,
  calculateInvoiceTotals,
  roundCurrency,
  sanitizeId,
  summarizeItems,
  todayIsoDate,
  type LineItemDraft,
} from './invoiceMath';
import {
  isPremiumTemplate,
  type BusinessProfile,
  type CloudBackupRecord,
  type CurrencyCode,
  type Customer,
  type DiscountType,
  type Invoice,
  type InvoiceItem,
  type InvoiceStatus,
  type InvoiceTemplate,
  type Product,
  type SupportTicket,
  type ThemeMode,
} from '../types/models';

export function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

// ---------------- Business Profile ----------------
export async function fetchBusinessProfile(uid: string): Promise<BusinessProfile | null> {
  const path = `users/${uid}/profile/business`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'profile', 'business'));
    if (!snap.exists()) return null;
    return snap.data() as BusinessProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createBusinessProfile(
  uid: string,
  input: {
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
    defaultTaxLabel: string;
    defaultTaxRate: number;
    defaultPaymentTerms?: string;
    defaultNotes?: string;
    themeMode?: ThemeMode;
    pdfTemplate?: InvoiceTemplate;
  },
): Promise<void> {
  const path = `users/${uid}/profile/business`;
  const cleanPrefix =
    input.invoicePrefix
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 16) || 'INV';

  const payload = {
    ownerId: uid,
    businessName: input.businessName.trim().slice(0, 120),
    ownerName: (input.ownerName ?? '').trim().slice(0, 100),
    email: input.email.trim().slice(0, 160),
    phone: (input.phone ?? '').trim().slice(0, 40),
    address: (input.address ?? '').trim().slice(0, 300),
    taxId: (input.taxId ?? '').trim().slice(0, 60),
    website: (input.website ?? '').trim().slice(0, 200),
    logoDataUrl: (input.logoDataUrl ?? '').slice(0, 120000),
    currency: input.currency,
    invoicePrefix: cleanPrefix,
    nextInvoiceNumber: 1001,
    defaultTaxLabel: (input.defaultTaxLabel || 'TAX').trim().slice(0, 24),
    defaultTaxRate: Math.min(100, Math.max(0, roundCurrency(input.defaultTaxRate))),
    defaultPaymentTerms: (input.defaultPaymentTerms ?? 'Payment due within 14 days of invoice date.').slice(0, 500),
    defaultNotes: (input.defaultNotes ?? 'Thank you for your business.').slice(0, 500),
    themeMode: input.themeMode ?? 'light',
    pdfTemplate: input.pdfTemplate ?? 'modern',
    subscriptionPlan: 'trial' as const,
    trialEndsAt: addDaysIsoDate(todayIsoDate(), 30),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'profile', 'business'), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBusinessProfile(
  uid: string,
  updates: Partial<{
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
  }>,
): Promise<void> {
  const path = `users/${uid}/profile/business`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (updates.businessName !== undefined) clean.businessName = updates.businessName.trim().slice(0, 120);
  if (updates.ownerName !== undefined) clean.ownerName = updates.ownerName.trim().slice(0, 100);
  if (updates.email !== undefined) clean.email = updates.email.trim().slice(0, 160);
  if (updates.phone !== undefined) clean.phone = updates.phone.trim().slice(0, 40);
  if (updates.address !== undefined) clean.address = updates.address.trim().slice(0, 300);
  if (updates.taxId !== undefined) clean.taxId = updates.taxId.trim().slice(0, 60);
  if (updates.website !== undefined) clean.website = updates.website.trim().slice(0, 200);
  if (updates.logoDataUrl !== undefined) clean.logoDataUrl = updates.logoDataUrl.slice(0, 120000);
  if (updates.currency !== undefined) clean.currency = updates.currency;
  if (updates.invoicePrefix !== undefined) {
    clean.invoicePrefix =
      updates.invoicePrefix
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 16) || 'INV';
  }
  if (updates.nextInvoiceNumber !== undefined) {
    clean.nextInvoiceNumber = Math.max(1, Math.min(9999999, Math.floor(updates.nextInvoiceNumber)));
  }
  if (updates.defaultTaxLabel !== undefined) clean.defaultTaxLabel = updates.defaultTaxLabel.trim().slice(0, 24);
  if (updates.defaultTaxRate !== undefined) {
    clean.defaultTaxRate = Math.min(100, Math.max(0, roundCurrency(updates.defaultTaxRate)));
  }
  if (updates.defaultPaymentTerms !== undefined) clean.defaultPaymentTerms = updates.defaultPaymentTerms.slice(0, 500);
  if (updates.defaultNotes !== undefined) clean.defaultNotes = updates.defaultNotes.slice(0, 500);
  if (updates.themeMode !== undefined) clean.themeMode = updates.themeMode;
  if (updates.pdfTemplate !== undefined) clean.pdfTemplate = updates.pdfTemplate;

  try {
    await commitWrite(updateDoc(doc(db, 'users', uid, 'profile', 'business'), clean));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------- Customers ----------------
export async function listCustomers(uid: string): Promise<Customer[]> {
  const path = `users/${uid}/customers`;
  try {
    const q = query(
      collection(db, 'users', uid, 'customers'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Customer)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCustomer(
  uid: string,
  input: Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const customerId = existingId ? sanitizeId(existingId) : makeId('cust');
  const path = `users/${uid}/customers/${customerId}`;
  try {
    if (existingId) {
      await commitWrite(updateDoc(doc(db, 'users', uid, 'customers', customerId), {
        name: input.name.trim().slice(0, 120),
        company: (input.company ?? '').trim().slice(0, 120),
        email: input.email.trim().slice(0, 160),
        phone: (input.phone ?? '').trim().slice(0, 40),
        address: (input.address ?? '').trim().slice(0, 300),
        taxId: (input.taxId ?? '').trim().slice(0, 60),
        notes: (input.notes ?? '').trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      }));
    } else {
      await commitWrite(setDoc(doc(db, 'users', uid, 'customers', customerId), {
        id: customerId,
        ownerId: uid,
        name: input.name.trim().slice(0, 120),
        company: (input.company ?? '').trim().slice(0, 120),
        email: input.email.trim().slice(0, 160),
        phone: (input.phone ?? '').trim().slice(0, 40),
        address: (input.address ?? '').trim().slice(0, 300),
        taxId: (input.taxId ?? '').trim().slice(0, 60),
        notes: (input.notes ?? '').trim().slice(0, 400),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }));
    }
    return customerId;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function removeCustomer(uid: string, customerId: string): Promise<void> {
  const path = `users/${uid}/customers/${customerId}`;
  try {
    await commitWrite(deleteDoc(doc(db, 'users', uid, 'customers', customerId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------- Products ----------------
export async function listProducts(uid: string): Promise<Product[]> {
  const path = `users/${uid}/products`;
  try {
    const q = query(
      collection(db, 'users', uid, 'products'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Product)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProduct(
  uid: string,
  input: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const productId = existingId ? sanitizeId(existingId) : makeId('prod');
  const path = `users/${uid}/products/${productId}`;
  const cleanPayload = {
    name: input.name.trim().slice(0, 120),
    description: (input.description ?? '').trim().slice(0, 400),
    sku: (input.sku ?? '').trim().slice(0, 40),
    unitPrice: Math.max(0, roundCurrency(input.unitPrice)),
    unit: (input.unit || 'unit').trim().slice(0, 24),
    defaultTaxRate: Math.min(100, Math.max(0, roundCurrency(input.defaultTaxRate))),
  };
  try {
    if (existingId) {
      await commitWrite(updateDoc(doc(db, 'users', uid, 'products', productId), {
        ...cleanPayload,
        updatedAt: serverTimestamp(),
      }));
    } else {
      await commitWrite(setDoc(doc(db, 'users', uid, 'products', productId), {
        id: productId,
        ownerId: uid,
        ...cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }));
    }
    return productId;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function removeProduct(uid: string, productId: string): Promise<void> {
  const path = `users/${uid}/products/${productId}`;
  try {
    await commitWrite(deleteDoc(doc(db, 'users', uid, 'products', productId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------- Invoices & Items Subcollection ----------------
export async function listInvoices(uid: string): Promise<Invoice[]> {
  const path = `users/${uid}/invoices`;
  try {
    const q = query(
      collection(db, 'users', uid, 'invoices'),
      where('ownerId', '==', uid),
      limit(250),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Invoice)
      .sort((a, b) => {
        const dateCmp = b.issueDate.localeCompare(a.issueDate);
        if (dateCmp !== 0) return dateCmp;
        return b.invoiceNumber.localeCompare(a.invoiceNumber);
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchInvoiceItems(uid: string, invoiceId: string): Promise<InvoiceItem[]> {
  const path = `users/${uid}/invoices/${invoiceId}/items`;
  try {
    const q = query(
      collection(db, 'users', uid, 'invoices', invoiceId, 'items'),
      where('ownerId', '==', uid),
      orderBy('sortOrder', 'asc'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as InvoiceItem);
  } catch (error) {
    // Fallback without orderBy in case composite index is still building
    try {
      const qFallback = query(
        collection(db, 'users', uid, 'invoices', invoiceId, 'items'),
        where('ownerId', '==', uid),
        limit(200),
      );
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => d.data() as InvoiceItem)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.LIST, path);
    }
  }
}

export interface SaveInvoiceInput {
  existingInvoiceId?: string;
  invoiceNumber: string;
  nextInvoiceNumberAfterCreate?: number;
  customerId: string;
  customerName: string;
  customerCompany?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
  customerTaxId?: string;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  currency: CurrencyCode;
  discountType: DiscountType;
  discountValue: number;
  taxLabel: string;
  taxRate: number;
  amountPaid: number;
  notes?: string;
  paymentTerms?: string;
  template: InvoiceTemplate;
  items: LineItemDraft[];
  previousItemIds?: string[];
}

export async function saveInvoiceWithItems(uid: string, input: SaveInvoiceInput): Promise<string> {
  const invoiceId = input.existingInvoiceId
    ? sanitizeId(input.existingInvoiceId)
    : makeId('inv');
  const path = `users/${uid}/invoices/${invoiceId}`;

  const totals = calculateInvoiceTotals(
    input.items,
    input.discountType,
    input.discountValue,
    input.taxRate,
    input.status === 'paid' ? Number.MAX_SAFE_INTEGER : input.amountPaid,
  );
  const finalAmountPaid = input.status === 'paid'
    ? totals.total
    : roundCurrency(Math.min(totals.total, Math.max(0, input.amountPaid)));

  const cleanInvoiceNumber = input.invoiceNumber
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40) || 'INV-1001';

  const itemsForDoc: InvoiceItem[] = input.items.map((item, idx) => ({
    id: sanitizeId(item.id || makeId('item')),
    ownerId: uid,
    productId: (item.productId ?? '').slice(0, 128),
    name: item.name.trim().slice(0, 120),
    description: (item.description ?? '').trim().slice(0, 300),
    quantity: Math.max(0.01, item.quantity),
    unit: (item.unit ?? 'unit').trim().slice(0, 24),
    unitPrice: Math.max(0, roundCurrency(item.unitPrice)),
    lineTotal: totals.lineTotals[idx] ?? 0,
    sortOrder: idx,
  }));

  const batch = writeBatch(db);
  const invoiceRef = doc(db, 'users', uid, 'invoices', invoiceId);

  const invoicePayload = {
    customerId: sanitizeId(input.customerId || 'walk_in'),
    customerName: input.customerName.trim().slice(0, 120),
    customerCompany: (input.customerCompany ?? '').trim().slice(0, 120),
    customerEmail: (input.customerEmail ?? '').trim().slice(0, 160),
    customerPhone: (input.customerPhone ?? '').trim().slice(0, 40),
    customerAddress: (input.customerAddress ?? '').trim().slice(0, 300),
    customerTaxId: (input.customerTaxId ?? '').trim().slice(0, 60),
    issueDate: input.issueDate,
    dueDate: input.dueDate,
    status: input.status,
    currency: input.currency,
    subtotal: totals.subtotal,
    discountType: input.discountType,
    discountValue:
      input.discountType === 'percent'
        ? Math.min(100, Math.max(0, input.discountValue))
        : Math.max(0, roundCurrency(input.discountValue)),
    discountAmount: totals.discountAmount,
    taxLabel: (input.taxLabel || 'TAX').trim().slice(0, 24),
    taxRate: Math.min(100, Math.max(0, roundCurrency(input.taxRate))),
    taxAmount: totals.taxAmount,
    total: totals.total,
    amountPaid: finalAmountPaid,
    notes: (input.notes ?? '').trim().slice(0, 600),
    paymentTerms: (input.paymentTerms ?? '').trim().slice(0, 600),
    template: input.template,
    itemsCount: itemsForDoc.length,
    itemsSummary: summarizeItems(itemsForDoc),
    updatedAt: serverTimestamp(),
  };

  if (input.existingInvoiceId) {
    batch.update(invoiceRef, invoicePayload);
  } else {
    batch.set(invoiceRef, {
      id: invoiceId,
      ownerId: uid,
      invoiceNumber: cleanInvoiceNumber,
      ...invoicePayload,
      createdAt: serverTimestamp(),
    });
    if (input.nextInvoiceNumberAfterCreate) {
      batch.update(doc(db, 'users', uid, 'profile', 'business'), {
        nextInvoiceNumber: input.nextInvoiceNumberAfterCreate,
        updatedAt: serverTimestamp(),
      });
    }
  }

  // Write items subcollection atomically
  const newItemIds = new Set(itemsForDoc.map((i) => i.id));
  if (input.previousItemIds) {
    for (const oldId of input.previousItemIds) {
      if (!newItemIds.has(oldId)) {
        batch.delete(doc(db, 'users', uid, 'invoices', invoiceId, 'items', oldId));
      }
    }
  }

  for (const item of itemsForDoc) {
    batch.set(doc(db, 'users', uid, 'invoices', invoiceId, 'items', item.id), item);
  }

  try {
    await batch.commit();
    return invoiceId;
  } catch (error) {
    handleFirestoreError(
      error,
      input.existingInvoiceId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function updateInvoiceStatus(
  uid: string,
  invoice: Invoice,
  nextStatus: InvoiceStatus,
  nextAmountPaid?: number,
): Promise<void> {
  const path = `users/${uid}/invoices/${invoice.id}`;
  const paidAmount =
    nextStatus === 'paid'
      ? invoice.total
      : nextAmountPaid !== undefined
        ? roundCurrency(Math.min(invoice.total, Math.max(0, nextAmountPaid)))
        : nextStatus === 'draft'
          ? 0
          : invoice.amountPaid;

  try {
    await commitWrite(updateDoc(doc(db, 'users', uid, 'invoices', invoice.id), {
      status: nextStatus,
      amountPaid: paidAmount,
      updatedAt: serverTimestamp(),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDraftInvoice(uid: string, invoiceId: string): Promise<void> {
  const path = `users/${uid}/invoices/${invoiceId}`;
  try {
    const items = await fetchInvoiceItems(uid, invoiceId);
    const batch = writeBatch(db);
    for (const item of items) {
      batch.delete(doc(db, 'users', uid, 'invoices', invoiceId, 'items', item.id));
    }
    batch.delete(doc(db, 'users', uid, 'invoices', invoiceId));
    await commitWrite(batch.commit());
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function isOfflineMode(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Firebase JS SDK keeps write promises pending until server acknowledgement when offline,
 * even though the mutation is already persisted to IndexedDB local cache.
 * Resolving immediately when offline avoids infinite spinners while letting sync complete automatically.
 */
async function commitWrite(promise: Promise<void>): Promise<{ queuedOffline: boolean }> {
  if (isOfflineMode()) {
    void promise.catch((err) => {
      console.error('Deferred offline Firestore write failed on sync:', err);
    });
    return { queuedOffline: true };
  }
  await promise;
  return { queuedOffline: false };
}

export interface SaveInvoiceResult {
  invoiceId: string;
  queuedOffline: boolean;
  localInvoice: Invoice;
  localItems: InvoiceItem[];
}

export async function saveInvoiceWithItemsOfflineSafe(
  uid: string,
  input: SaveInvoiceInput,
): Promise<SaveInvoiceResult> {
  const invoiceId = input.existingInvoiceId
    ? sanitizeId(input.existingInvoiceId)
    : makeId('inv');
  const path = `users/${uid}/invoices/${invoiceId}`;

  const clampedDiscountValue =
    input.discountType === 'percent'
      ? Math.min(100, Math.max(0, input.discountValue))
      : Math.max(0, roundCurrency(input.discountValue));

  const totals = calculateInvoiceTotals(
    input.items,
    input.discountType,
    clampedDiscountValue,
    input.taxRate,
    input.status === 'paid' ? Number.MAX_SAFE_INTEGER : input.amountPaid,
  );
  const effectiveDiscountValue =
    input.discountType === 'fixed'
      ? Math.min(totals.subtotal, clampedDiscountValue)
      : clampedDiscountValue;
  const finalAmountPaid =
    input.status === 'paid'
      ? totals.total
      : roundCurrency(Math.min(totals.total, Math.max(0, input.amountPaid)));

  const cleanInvoiceNumber =
    input.invoiceNumber
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 40) || 'INV-1001';

  const itemsForDoc: InvoiceItem[] = input.items.map((item, idx) => ({
    id: sanitizeId(item.id || makeId('item')),
    ownerId: uid,
    productId: (item.productId ?? '').slice(0, 128),
    name: item.name.trim().slice(0, 120),
    description: (item.description ?? '').trim().slice(0, 300),
    quantity: Math.max(0.01, item.quantity),
    unit: (item.unit ?? 'unit').trim().slice(0, 24),
    unitPrice: Math.max(0, roundCurrency(item.unitPrice)),
    lineTotal: totals.lineTotals[idx] ?? 0,
    sortOrder: idx,
  }));

  const batch = writeBatch(db);
  const invoiceRef = doc(db, 'users', uid, 'invoices', invoiceId);

  const invoiceFields = {
    customerId: sanitizeId(input.customerId || 'walk_in'),
    customerName: input.customerName.trim().slice(0, 120),
    customerCompany: (input.customerCompany ?? '').trim().slice(0, 120),
    customerEmail: (input.customerEmail ?? '').trim().slice(0, 160),
    customerPhone: (input.customerPhone ?? '').trim().slice(0, 40),
    customerAddress: (input.customerAddress ?? '').trim().slice(0, 300),
    customerTaxId: (input.customerTaxId ?? '').trim().slice(0, 60),
    issueDate: input.issueDate,
    dueDate: input.dueDate,
    status: input.status,
    currency: input.currency,
    subtotal: totals.subtotal,
    discountType: input.discountType,
    discountValue: effectiveDiscountValue,
    discountAmount: totals.discountAmount,
    taxLabel: (input.taxLabel || 'TAX').trim().slice(0, 24),
    taxRate: Math.min(100, Math.max(0, roundCurrency(input.taxRate))),
    taxAmount: totals.taxAmount,
    total: totals.total,
    amountPaid: finalAmountPaid,
    notes: (input.notes ?? '').trim().slice(0, 600),
    paymentTerms: (input.paymentTerms ?? '').trim().slice(0, 600),
    template: input.template,
    itemsCount: itemsForDoc.length,
    itemsSummary: summarizeItems(itemsForDoc),
  };

  if (input.existingInvoiceId) {
    batch.update(invoiceRef, {
      ...invoiceFields,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(invoiceRef, {
      id: invoiceId,
      ownerId: uid,
      invoiceNumber: cleanInvoiceNumber,
      ...invoiceFields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (input.nextInvoiceNumberAfterCreate) {
      batch.update(doc(db, 'users', uid, 'profile', 'business'), {
        nextInvoiceNumber: input.nextInvoiceNumberAfterCreate,
        updatedAt: serverTimestamp(),
      });
    }
  }

  const newItemIds = new Set(itemsForDoc.map((i) => i.id));
  if (input.previousItemIds) {
    for (const oldId of input.previousItemIds) {
      if (!newItemIds.has(oldId)) {
        batch.delete(doc(db, 'users', uid, 'invoices', invoiceId, 'items', oldId));
      }
    }
  }

  for (const item of itemsForDoc) {
    batch.set(doc(db, 'users', uid, 'invoices', invoiceId, 'items', item.id), item);
  }

  try {
    const { queuedOffline } = await commitWrite(batch.commit());
    return {
      invoiceId,
      queuedOffline,
      localInvoice: {
        id: invoiceId,
        ownerId: uid,
        invoiceNumber: cleanInvoiceNumber,
        ...invoiceFields,
      },
      localItems: itemsForDoc,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      input.existingInvoiceId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

// ---------------- Complete JSON Backup & Restore ----------------
export interface NovaBackupPayload {
  version: 2;
  exportedAt: string;
  app: 'NOVA BILL MAKER';
  profile: Omit<BusinessProfile, 'logoDataUrl' | 'createdAt' | 'updatedAt'>;
  customers: Omit<Customer, 'createdAt' | 'updatedAt'>[];
  products: Omit<Product, 'createdAt' | 'updatedAt'>[];
  invoices: Array<
    Omit<Invoice, 'createdAt' | 'updatedAt'> & {
      items?: InvoiceItem[];
    }
  >;
}

export async function exportWorkspaceBackup(
  uid: string,
  profile: BusinessProfile,
  customers: Customer[],
  products: Product[],
  invoices: Invoice[],
): Promise<NovaBackupPayload> {
  const invoicesWithItems = await Promise.all(
    invoices.map(async (inv) => {
      let items: InvoiceItem[] = [];
      try {
        items = await fetchInvoiceItems(uid, inv.id);
      } catch {
        items = [];
      }
      const { createdAt: _c, updatedAt: _u, ...rest } = inv;
      void _c;
      void _u;
      return { ...rest, items };
    }),
  );

  const { logoDataUrl: _logo, createdAt: _pc, updatedAt: _pu, ...profileRest } = profile;
  void _logo;
  void _pc;
  void _pu;

  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    app: 'NOVA BILL MAKER',
    profile: profileRest,
    customers: customers.map(({ createdAt: _c, updatedAt: _u, ...r }) => {
      void _c;
      void _u;
      return r;
    }),
    products: products.map(({ createdAt: _c, updatedAt: _u, ...r }) => {
      void _c;
      void _u;
      return r;
    }),
    invoices: invoicesWithItems,
  };
}

export interface RestoreResult {
  customersRestored: number;
  productsRestored: number;
  invoicesRestored: number;
  skippedExisting: number;
}

export async function restoreWorkspaceBackup(
  uid: string,
  rawJson: string,
  existingIds: {
    customerIds: Set<string>;
    productIds: Set<string>;
    invoiceIds: Set<string>;
  },
  options?: { isPremium?: boolean },
): Promise<RestoreResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup structure.');
  }
  const data = parsed as Partial<NovaBackupPayload>;
  if (data.app !== 'NOVA BILL MAKER') {
    throw new Error('Backup file does not belong to NOVA BILL MAKER.');
  }

  const customers = Array.isArray(data.customers) ? data.customers.slice(0, 200) : [];
  const products = Array.isArray(data.products) ? data.products.slice(0, 200) : [];
  const invoices = Array.isArray(data.invoices) ? data.invoices.slice(0, 200) : [];

  const result: RestoreResult = {
    customersRestored: 0,
    productsRestored: 0,
    invoicesRestored: 0,
    skippedExisting: 0,
  };

  // Restore customers first so invoice references exist when validated by Firestore rules
  const validCustomerIds = new Set(existingIds.customerIds);
  for (const c of customers) {
    if (!c?.name || typeof c.name !== 'string') continue;
    const cid = sanitizeId(c.id || makeId('cust'));
    if (validCustomerIds.has(cid)) {
      result.skippedExisting += 1;
      continue;
    }
    await setDoc(doc(db, 'users', uid, 'customers', cid), {
      id: cid,
      ownerId: uid,
      name: c.name.trim().slice(0, 120),
      company: (c.company ?? '').toString().trim().slice(0, 120),
      email: (c.email ?? '').toString().trim().slice(0, 160),
      phone: (c.phone ?? '').toString().trim().slice(0, 40),
      address: (c.address ?? '').toString().trim().slice(0, 300),
      taxId: (c.taxId ?? '').toString().trim().slice(0, 60),
      notes: (c.notes ?? '').toString().trim().slice(0, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    validCustomerIds.add(cid);
    result.customersRestored += 1;
  }

  // Restore products
  for (const p of products) {
    if (!p?.name || typeof p.name !== 'string') continue;
    const pid = sanitizeId(p.id || makeId('prod'));
    if (existingIds.productIds.has(pid)) {
      result.skippedExisting += 1;
      continue;
    }
    await setDoc(doc(db, 'users', uid, 'products', pid), {
      id: pid,
      ownerId: uid,
      name: p.name.trim().slice(0, 120),
      description: (p.description ?? '').toString().trim().slice(0, 400),
      sku: (p.sku ?? '').toString().trim().slice(0, 40),
      unitPrice: Math.max(0, roundCurrency(Number(p.unitPrice) || 0)),
      unit: (p.unit || 'unit').toString().trim().slice(0, 24),
      defaultTaxRate: Math.min(100, Math.max(0, roundCurrency(Number(p.defaultTaxRate) || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    result.productsRestored += 1;
  }

  // Restore invoices with recalculated totals & line items
  for (const inv of invoices) {
    if (!inv?.invoiceNumber || !inv?.customerName) continue;
    const invId = sanitizeId(inv.id || makeId('inv'));
    if (existingIds.invoiceIds.has(invId)) {
      result.skippedExisting += 1;
      continue;
    }
    const rawItems = Array.isArray(inv.items) && inv.items.length > 0
      ? inv.items
      : [
          {
            id: makeId('item'),
            ownerId: uid,
            name: (inv.itemsSummary || 'Restored line item').slice(0, 120),
            description: '',
            quantity: 1,
            unit: 'unit',
            unitPrice: Math.max(0, roundCurrency(Number(inv.subtotal) || Number(inv.total) || 0)),
            lineTotal: Math.max(0, roundCurrency(Number(inv.subtotal) || Number(inv.total) || 0)),
            sortOrder: 0,
          },
        ];

    const draftItems: LineItemDraft[] = rawItems.map((it) => ({
      id: sanitizeId(it.id || makeId('item')),
      productId: (it.productId ?? '').toString().slice(0, 128),
      name: (it.name || 'Line item').toString().trim().slice(0, 120),
      description: (it.description ?? '').toString().trim().slice(0, 300),
      quantity: Math.max(0.01, Number(it.quantity) || 1),
      unit: (it.unit || 'unit').toString().trim().slice(0, 24),
      unitPrice: Math.max(0, roundCurrency(Number(it.unitPrice) || 0)),
    }));

    const safeCustomerId =
      inv.customerId && inv.customerId !== 'walk_in' && validCustomerIds.has(sanitizeId(inv.customerId))
        ? sanitizeId(inv.customerId)
        : 'walk_in';

    const issueDate = /^\d{4}-\d{2}-\d{2}$/.test(String(inv.issueDate))
      ? String(inv.issueDate)
      : todayIsoDate();
    const dueDate =
      /^\d{4}-\d{2}-\d{2}$/.test(String(inv.dueDate)) && String(inv.dueDate) >= issueDate
        ? String(inv.dueDate)
        : issueDate;

    const restoredStatus: InvoiceStatus =
      inv.status === 'paid' || inv.status === 'sent' || inv.status === 'draft'
        ? inv.status
        : 'draft';

    await saveInvoiceWithItemsOfflineSafe(uid, {
      invoiceNumber: String(inv.invoiceNumber),
      customerId: safeCustomerId,
      customerName: String(inv.customerName),
      customerCompany: inv.customerCompany,
      customerEmail: inv.customerEmail,
      customerPhone: inv.customerPhone,
      customerAddress: inv.customerAddress,
      customerTaxId: inv.customerTaxId,
      issueDate,
      dueDate,
      status: restoredStatus,
      currency: inv.currency || 'USD',
      discountType: inv.discountType === 'fixed' ? 'fixed' : 'percent',
      discountValue: Math.max(0, Number(inv.discountValue) || 0),
      taxLabel: inv.taxLabel || 'TAX',
      taxRate: Math.min(100, Math.max(0, Number(inv.taxRate) || 0)),
      amountPaid: Math.max(0, Number(inv.amountPaid) || 0),
      notes: inv.notes,
      paymentTerms: inv.paymentTerms,
      template: (() => {
        const candidate = inv.template as InvoiceTemplate;
        const allowedAll: InvoiceTemplate[] = [
          'modern',
          'classic',
          'minimal',
          'executive',
          'aura',
          'corporate',
        ];
        if (!allowedAll.includes(candidate)) return 'modern';
        if (isPremiumTemplate(candidate) && !options?.isPremium) return 'modern';
        return candidate;
      })(),
      items: draftItems,
    });
    result.invoicesRestored += 1;
  }

  return result;
}

// ---------------- Cloud Backups (Premium create, Owner read/restore) ----------------
export async function listCloudBackups(uid: string): Promise<CloudBackupRecord[]> {
  const path = `users/${uid}/backups`;
  try {
    const q = query(
      collection(db, 'users', uid, 'backups'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CloudBackupRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudBackup(
  uid: string,
  input: {
    label: string;
    deviceLabel: string;
    checksumSha256: string;
    customersCount: number;
    productsCount: number;
    invoicesCount: number;
    payloadSizeBytes: number;
    payloadJson: string;
  },
): Promise<CloudBackupRecord> {
  const id = makeId('bkp');
  const path = `users/${uid}/backups/${id}`;
  const docData = {
    id,
    ownerId: uid,
    label: input.label.trim().slice(0, 120) || 'Cloud snapshot',
    deviceLabel: input.deviceLabel.trim().slice(0, 80) || 'Web browser',
    checksumSha256: input.checksumSha256.slice(0, 64),
    customersCount: Math.max(0, Math.floor(input.customersCount)),
    productsCount: Math.max(0, Math.floor(input.productsCount)),
    invoicesCount: Math.max(0, Math.floor(input.invoicesCount)),
    payloadSizeBytes: Math.max(2, Math.floor(input.payloadSizeBytes)),
    payloadJson: input.payloadJson,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'backups', id), docData);
    return { ...docData, createdAt: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteCloudBackup(uid: string, backupId: string): Promise<void> {
  const safeId = sanitizeId(backupId);
  const path = `users/${uid}/backups/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'backups', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------- Priority Support Tickets (Premium create, Owner read) ----------------
export async function listSupportTickets(uid: string): Promise<SupportTicket[]> {
  const path = `users/${uid}/supportTickets`;
  try {
    const q = query(
      collection(db, 'users', uid, 'supportTickets'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SupportTicket);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSupportTicket(
  uid: string,
  input: {
    subject: string;
    category: SupportTicket['category'];
    message: string;
  },
): Promise<SupportTicket> {
  const id = makeId('tkt');
  const path = `users/${uid}/supportTickets/${id}`;
  const docData = {
    id,
    ownerId: uid,
    subject: input.subject.trim().slice(0, 140),
    category: input.category,
    priority: 'priority' as const,
    message: input.message.trim().slice(0, 2000),
    status: 'open' as const,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'supportTickets', id), docData);
    return { ...docData, createdAt: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

