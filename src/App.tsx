import React from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  LayoutDashboard,
  FileText,
  Users,
  Package,
  BarChart3,
  Settings,
  CreditCard,
  Plus,
  WifiOff,
  Sun,
  Moon,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  createBusinessProfile,
  createSupportTicket,
  deleteCloudBackup,
  deleteDraftInvoice,
  exportWorkspaceBackup,
  fetchBusinessProfile,
  fetchInvoiceItems,
  isOfflineMode,
  listCloudBackups,
  listCustomers,
  listInvoices,
  listProducts,
  listSupportTickets,
  makeId,
  removeCustomer,
  removeProduct,
  restoreWorkspaceBackup,
  saveCloudBackup,
  saveCustomer,
  saveInvoiceWithItemsOfflineSafe,
  saveProduct,
  updateBusinessProfile,
  updateInvoiceStatus,
  type SaveInvoiceInput,
} from './lib/firestoreRepo';
import {
  authorizePrioritySupport,
  defaultFreeEntitlement,
  fetchSubscriptionEntitlement,
  formatEntitlementStateLabel,
  prepareServerCloudBackup,
} from './lib/subscription';
import type {
  AppRoute,
  BusinessProfile,
  CloudBackupRecord,
  CurrencyCode,
  Customer,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  InvoiceTemplate,
  Product,
  SubscriptionEntitlement,
  SupportTicket,
} from './types/models';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { BusinessSetupScreen } from './components/BusinessSetupScreen';
import { DashboardView } from './components/DashboardView';
import { CustomersView } from './components/CustomersView';
import { ProductsView } from './components/ProductsView';
import { InvoiceHistoryView } from './components/InvoiceHistoryView';
import { InvoiceMakerView } from './components/InvoiceMakerView';
import { ReportsView } from './components/ReportsView';
import { PlansView } from './components/PlansView';
import { SettingsView } from './components/SettingsView';
import { PdfPreviewModal } from './components/PdfPreviewModal';
import {
  BrandLogo,
  Button,
  NOVA_DEFAULT_LOGO,
  ToastBanner,
} from './components/ui/NovaPrimitives';

const SIDEBAR_NAV_ITEMS: {
  id: AppRoute;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: LayoutDashboard },
  { id: 'invoices', label: 'Invoices', mobileLabel: 'Invoices', icon: FileText },
  { id: 'customers', label: 'Customers', mobileLabel: 'Clients', icon: Users },
  { id: 'products', label: 'Products', mobileLabel: 'Items', icon: Package },
  { id: 'reports', label: 'Reports', mobileLabel: 'Reports', icon: BarChart3 },
  { id: 'plans', label: 'Plans', mobileLabel: 'Plans', icon: CreditCard },
  { id: 'settings', label: 'Settings', mobileLabel: 'Settings', icon: Settings },
];

const MOBILE_NAV_ITEMS = SIDEBAR_NAV_ITEMS.filter((item) => item.id !== 'plans');

function NovaWorkspace() {
  const [authReady, setAuthReady] = React.useState(false);
  const [user, setUser] = React.useState<User | null>(null);
  const [signingIn, setSigningIn] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);

  const [profile, setProfile] = React.useState<BusinessProfile | null>(null);
  const [profileChecked, setProfileChecked] = React.useState(false);
  const [savingProfile, setSavingProfile] = React.useState(false);

  const [customers, setCustomers] = React.useState<Customer[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [invoices, setInvoices] = React.useState<Invoice[]>([]);
  const [loadingData, setLoadingData] = React.useState(false);

  const [entitlement, setEntitlement] = React.useState<SubscriptionEntitlement>(() =>
    defaultFreeEntitlement(''),
  );
  const [refreshingEntitlement, setRefreshingEntitlement] = React.useState(false);
  const [cloudBackups, setCloudBackups] = React.useState<CloudBackupRecord[]>([]);
  const [loadingBackups, setLoadingBackups] = React.useState(false);
  const [supportTickets, setSupportTickets] = React.useState<SupportTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = React.useState(false);

  const [route, setRoute] = React.useState<AppRoute>('dashboard');
  const [invoiceCustomerPreset, setInvoiceCustomerPreset] = React.useState<Customer | null>(null);
  const [editingInvoice, setEditingInvoice] = React.useState<Invoice | null>(null);
  const [editingItems, setEditingItems] = React.useState<InvoiceItem[]>([]);

  const [previewInvoice, setPreviewInvoice] = React.useState<Invoice | null>(null);
  const [previewItems, setPreviewItems] = React.useState<InvoiceItem[]>([]);
  const [loadingPreviewItems, setLoadingPreviewItems] = React.useState(false);

  const [isOffline, setIsOffline] = React.useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [toast, setToast] = React.useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showToast = React.useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, message });
  }, []);

  React.useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const loadWorkspaceData = React.useCallback(async (uid: string) => {
    setLoadingData(true);
    try {
      const [custList, prodList, invList] = await Promise.all([
        listCustomers(uid),
        listProducts(uid),
        listInvoices(uid),
      ]);
      setCustomers(custList);
      setProducts(prodList);
      setInvoices(invList);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to load records from Firestore.',
        'error',
      );
    } finally {
      setLoadingData(false);
    }
  }, [showToast]);

  const refreshEntitlement = React.useCallback(async (uid: string) => {
    setRefreshingEntitlement(true);
    try {
      const next = await fetchSubscriptionEntitlement(uid);
      setEntitlement(next);
    } finally {
      setRefreshingEntitlement(false);
    }
  }, []);

  const loadPremiumCollections = React.useCallback(async (uid: string) => {
    setLoadingBackups(true);
    setLoadingTickets(true);
    try {
      const [bkpList, tktList] = await Promise.all([
        listCloudBackups(uid).catch(() => [] as CloudBackupRecord[]),
        listSupportTickets(uid).catch(() => [] as SupportTicket[]),
      ]);
      setCloudBackups(bkpList);
      setSupportTickets(tktList);
    } finally {
      setLoadingBackups(false);
      setLoadingTickets(false);
    }
  }, []);

  React.useEffect(() => {
    const goOnline = () => {
      setIsOffline(false);
      if (user && profile) {
        showToast('Back online — syncing workspace...');
        void loadWorkspaceData(user.uid);
        void refreshEntitlement(user.uid);
        void loadPremiumCollections(user.uid);
        void fetchBusinessProfile(user.uid).then((bp) => {
          if (bp) setProfile(bp);
        });
      }
    };
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [user, profile, loadWorkspaceData, refreshEntitlement, loadPremiumCollections, showToast]);

  // Sync Tailwind v4 dark mode class with profile theme
  React.useEffect(() => {
    const isDark = profile?.themeMode === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [profile?.themeMode]);

  // Auth listener
  React.useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setProfileChecked(true);
        setCustomers([]);
        setProducts([]);
        setInvoices([]);
        setCloudBackups([]);
        setSupportTickets([]);
        setEntitlement(defaultFreeEntitlement(''));
        document.documentElement.classList.remove('dark');
        return;
      }
      setProfileChecked(false);
      try {
        const [bp] = await Promise.all([
          fetchBusinessProfile(nextUser.uid),
          refreshEntitlement(nextUser.uid),
        ]);
        setProfile(bp);
        if (bp) {
          await Promise.all([
            loadWorkspaceData(nextUser.uid),
            loadPremiumCollections(nextUser.uid),
          ]);
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Could not fetch business profile.',
          'error',
        );
      } finally {
        setProfileChecked(true);
      }
    });
    return unsub;
  }, [loadWorkspaceData, refreshEntitlement, loadPremiumCollections, showToast]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setRoute('dashboard');
  };

  const handleCreateBusinessProfile = async (input: {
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
  }) => {
    if (!user) return;
    setSavingProfile(true);
    try {
      await createBusinessProfile(user.uid, input);
      const bp = await fetchBusinessProfile(user.uid);
      setProfile(bp);
      await loadWorkspaceData(user.uid);
      showToast('Business profile saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const openNewInvoice = (presetCustomer?: Customer | null) => {
    setEditingInvoice(null);
    setEditingItems([]);
    setInvoiceCustomerPreset(presetCustomer ?? null);
    setRoute('create-invoice');
  };

  const openEditInvoice = async (invoice: Invoice) => {
    if (!user) return;
    try {
      const items = await fetchInvoiceItems(user.uid, invoice.id);
      setEditingInvoice(invoice);
      setEditingItems(items);
      setInvoiceCustomerPreset(null);
      setRoute('create-invoice');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load invoice items.', 'error');
    }
  };

  const openPreviewInvoice = async (invoice: Invoice) => {
    if (!user) return;
    setPreviewInvoice(invoice);
    setLoadingPreviewItems(true);
    setPreviewItems([]);
    try {
      const items = await fetchInvoiceItems(user.uid, invoice.id);
      setPreviewItems(items);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load invoice details.', 'error');
    } finally {
      setLoadingPreviewItems(false);
    }
  };

  const handleSaveCustomer = async (
    data: Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => {
    if (!user) return;
    const savedId = await saveCustomer(user.uid, data, existingId);
    if (isOfflineMode()) {
      const local: Customer = { id: savedId, ownerId: user.uid, ...data };
      setCustomers((prev) => {
        const next = existingId
          ? prev.map((c) => (c.id === savedId ? { ...c, ...data } : c))
          : [...prev, local];
        return next.sort((a, b) => a.name.localeCompare(b.name));
      });
      showToast(
        existingId
          ? 'Customer updated offline (queued to sync).'
          : 'Customer saved offline (queued to sync).',
      );
      return;
    }
    const updated = await listCustomers(user.uid);
    setCustomers(updated);
    showToast(existingId ? 'Customer updated.' : 'Customer added.');
  };

  const handleDeleteCustomer = async (customer: Customer) => {
    if (!user) return;
    await removeCustomer(user.uid, customer.id);
    setCustomers((prev) => prev.filter((c) => c.id !== customer.id));
    showToast(`Removed ${customer.name}.`);
  };

  const handleSaveProduct = async (
    data: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => {
    if (!user) return;
    const savedId = await saveProduct(user.uid, data, existingId);
    if (isOfflineMode()) {
      const local: Product = { id: savedId, ownerId: user.uid, ...data };
      setProducts((prev) => {
        const next = existingId
          ? prev.map((p) => (p.id === savedId ? { ...p, ...data } : p))
          : [...prev, local];
        return next.sort((a, b) => a.name.localeCompare(b.name));
      });
      showToast(
        existingId
          ? 'Item updated offline (queued to sync).'
          : 'Item saved offline (queued to sync).',
      );
      return;
    }
    const updated = await listProducts(user.uid);
    setProducts(updated);
    showToast(existingId ? 'Item updated.' : 'Item added to catalog.');
  };

  const handleDeleteProduct = async (product: Product) => {
    if (!user) return;
    await removeProduct(user.uid, product.id);
    setProducts((prev) => prev.filter((p) => p.id !== product.id));
    showToast(`Removed ${product.name}.`);
  };

  const handleSaveInvoice = async (input: SaveInvoiceInput) => {
    if (!user) return;
    const result = await saveInvoiceWithItemsOfflineSafe(user.uid, input);
    setEditingInvoice(null);
    setEditingItems([]);
    setInvoiceCustomerPreset(null);
    setRoute('invoices');

    if (result.queuedOffline) {
      setInvoices((prev) => {
        const filtered = prev.filter((i) => i.id !== result.invoiceId);
        return [result.localInvoice, ...filtered].sort((a, b) => {
          const dCmp = b.issueDate.localeCompare(a.issueDate);
          return dCmp !== 0 ? dCmp : b.invoiceNumber.localeCompare(a.invoiceNumber);
        });
      });
      if (input.nextInvoiceNumberAfterCreate) {
        setProfile((prev) =>
          prev ? { ...prev, nextInvoiceNumber: input.nextInvoiceNumberAfterCreate! } : prev,
        );
      }
      setPreviewInvoice(result.localInvoice);
      setPreviewItems(result.localItems);
      setLoadingPreviewItems(false);
      showToast(`Saved ${input.invoiceNumber} offline — will sync when online.`);
      return;
    }

    const [freshProfile, freshInvoices] = await Promise.all([
      fetchBusinessProfile(user.uid),
      listInvoices(user.uid),
    ]);
    if (freshProfile) setProfile(freshProfile);
    setInvoices(freshInvoices);
    showToast(
      input.existingInvoiceId
        ? `Updated ${input.invoiceNumber}.`
        : `Created ${input.invoiceNumber}.`,
    );
    const saved = freshInvoices.find((i) => i.id === result.invoiceId);
    if (saved) {
      void openPreviewInvoice(saved);
    }
  };

  const handleInvoiceStatusChange = async (invoice: Invoice, nextStatus: InvoiceStatus) => {
    if (!user) return;
    await updateInvoiceStatus(user.uid, invoice, nextStatus);
    if (isOfflineMode()) {
      const updatedAmountPaid =
        nextStatus === 'paid' ? invoice.total : nextStatus === 'draft' ? 0 : invoice.amountPaid;
      setInvoices((prev) =>
        prev.map((i) =>
          i.id === invoice.id ? { ...i, status: nextStatus, amountPaid: updatedAmountPaid } : i,
        ),
      );
      if (previewInvoice?.id === invoice.id) {
        setPreviewInvoice({ ...invoice, status: nextStatus, amountPaid: updatedAmountPaid });
      }
      showToast(`Queued ${invoice.invoiceNumber} as ${nextStatus} (offline).`);
      return;
    }
    const fresh = await listInvoices(user.uid);
    setInvoices(fresh);
    if (previewInvoice?.id === invoice.id) {
      const updated = fresh.find((i) => i.id === invoice.id) ?? null;
      setPreviewInvoice(updated);
    }
    showToast(`Marked ${invoice.invoiceNumber} as ${nextStatus}.`);
  };

  const handleDeleteDraft = async (invoice: Invoice) => {
    if (!user) return;
    await deleteDraftInvoice(user.uid, invoice.id);
    setInvoices((prev) => prev.filter((i) => i.id !== invoice.id));
    showToast(`Deleted draft ${invoice.invoiceNumber}.`);
  };

  const handleUpdateSettings = async (updates: Parameters<typeof updateBusinessProfile>[1]) => {
    if (!user) return;
    await updateBusinessProfile(user.uid, updates);
    if (isOfflineMode()) {
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
      showToast('Settings saved offline (queued to sync).');
      return;
    }
    const fresh = await fetchBusinessProfile(user.uid);
    if (fresh) setProfile(fresh);
    showToast('Settings saved.');
  };

  const handleExportBackup = async () => {
    if (!user || !profile) return;
    const payload = await exportWorkspaceBackup(user.uid, profile, customers, products, invoices);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nova-bill-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleRestoreBackup = async (rawJson: string): Promise<string> => {
    if (!user) throw new Error('Sign in required before restoring a backup.');
    if (isOfflineMode()) {
      throw new Error('Reconnect to the internet before restoring a backup archive.');
    }
    const result = await restoreWorkspaceBackup(
      user.uid,
      rawJson,
      {
        customerIds: new Set(customers.map((c) => c.id)),
        productIds: new Set(products.map((p) => p.id)),
        invoiceIds: new Set(invoices.map((i) => i.id)),
      },
      { isPremium: entitlement.isPremium },
    );
    await loadWorkspaceData(user.uid);
    void makeId;
    return `Restored ${result.customersRestored} customers, ${result.productsRestored} products, and ${result.invoicesRestored} invoices (${result.skippedExisting} existing skipped).`;
  };

  const handleCreateCloudBackup = async (label: string) => {
    if (!user || !profile) return;
    if (isOfflineMode()) {
      throw new Error('Reconnect to the internet to save a cloud backup snapshot.');
    }
    const payload = await exportWorkspaceBackup(user.uid, profile, customers, products, invoices);
    const payloadJson = JSON.stringify(payload);
    const verified = await prepareServerCloudBackup(payloadJson);
    await saveCloudBackup(user.uid, {
      label,
      deviceLabel: typeof navigator !== 'undefined' && navigator.platform ? navigator.platform : 'Web browser',
      checksumSha256: verified.checksumSha256,
      customersCount: verified.customersCount,
      productsCount: verified.productsCount,
      invoicesCount: verified.invoicesCount,
      payloadSizeBytes: verified.payloadSizeBytes,
      payloadJson,
    });
    const list = await listCloudBackups(user.uid);
    setCloudBackups(list);
    showToast('Cloud snapshot saved and verified.');
  };

  const handleRestoreCloudBackup = async (backup: CloudBackupRecord): Promise<string> => {
    return handleRestoreBackup(backup.payloadJson);
  };

  const handleDeleteCloudBackup = async (backup: CloudBackupRecord) => {
    if (!user) return;
    await deleteCloudBackup(user.uid, backup.id);
    setCloudBackups((prev) => prev.filter((b) => b.id !== backup.id));
    showToast('Cloud snapshot removed.');
  };

  const handleCreateSupportTicket = async (input: {
    subject: string;
    category: SupportTicket['category'];
    message: string;
  }) => {
    if (!user) return;
    await authorizePrioritySupport();
    await createSupportTicket(user.uid, input);
    const list = await listSupportTickets(user.uid);
    setSupportTickets(list);
    showToast('Priority support ticket submitted.');
  };

  const toggleQuickTheme = async () => {
    if (!user || !profile) return;
    const nextTheme = profile.themeMode === 'dark' ? 'light' : 'dark';
    setProfile({ ...profile, themeMode: nextTheme });
    await updateBusinessProfile(user.uid, { themeMode: nextTheme });
  };

  // Loading gate
  if (!authReady || (user && !profileChecked)) {
    return (
      <div className="min-h-screen bg-white dark:bg-[#071120] flex flex-col items-center justify-center gap-3 p-6">
        <BrandLogo src={NOVA_DEFAULT_LOGO} size="lg" />
        <p className="font-display text-base font-semibold text-[#0B1B34] dark:text-white">
          NOVA BILL MAKER
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Loading workspace...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onGoogleSignIn={() => void handleGoogleSignIn()}
        signingIn={signingIn}
        error={authError}
      />
    );
  }

  if (!profile) {
    return (
      <BusinessSetupScreen
        defaultEmail={user.email ?? ''}
        defaultOwnerName={user.displayName ?? ''}
        saving={savingProfile}
        onSave={handleCreateBusinessProfile}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#071120] text-[#0B1B34] dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 bg-white dark:bg-[#0B1628] border-r border-[#E2E8F0] dark:border-slate-800 px-4 py-5 z-30">
        <div className="flex items-center gap-3 px-2 mb-6">
          <BrandLogo src={profile.logoDataUrl || NOVA_DEFAULT_LOGO} size="md" />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#0B1B34] dark:text-white truncate">
              NOVA BILL MAKER
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {profile.businessName}
            </p>
          </div>
        </div>

        <Button
          variant="primary"
          size="md"
          className="w-full mb-5"
          onClick={() => openNewInvoice()}
        >
          <Plus className="w-4 h-4" />
          Create invoice
        </Button>

        <nav className="flex-1 space-y-1" aria-label="Primary navigation">
          {SIDEBAR_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              route === item.id ||
              (route === 'create-invoice' && item.id === 'invoices');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EFF6FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-[#0B1B34] dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setRoute('plans')}
          className="mb-3 px-3 py-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0F1E36] text-left hover:border-[#2563EB] transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
            {entitlement.isPremium ? 'Premium Edition' : 'Free Edition'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {formatEntitlementStateLabel(entitlement)} · Manage plan
          </p>
        </button>

        <div className="pt-4 mt-4 border-t border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-2 px-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#0B1B34] dark:text-white truncate">
              {user.displayName || profile.ownerName || 'Account'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void toggleQuickTheme()}
            aria-label="Toggle theme"
            className="p-2 rounded-lg text-slate-500 hover:text-[#0B1B34] hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            {profile.themeMode === 'dark' ? (
              <Sun className="w-4 h-4" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen min-w-0">
        {/* Mobile Header (compact) */}
        <header className="no-print lg:hidden sticky top-0 z-20 h-14 px-4 bg-white/95 dark:bg-[#0B1628]/95 backdrop-blur border-b border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo src={profile.logoDataUrl || NOVA_DEFAULT_LOGO} size="sm" />
            <span className="font-display text-sm font-bold text-[#0B1B34] dark:text-white truncate">
              NOVA BILL MAKER
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setRoute('plans')}
              className="px-2 py-1 text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              {entitlement.isPremium ? 'Premium' : 'Free'}
            </button>
            <button
              type="button"
              onClick={() => void toggleQuickTheme()}
              aria-label="Toggle theme"
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300"
            >
              {profile.themeMode === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <Button size="sm" onClick={() => openNewInvoice()}>
              <Plus className="w-4 h-4" />
              New
            </Button>
          </div>
        </header>

        {/* Real Offline Banner (only shown when actually offline) */}
        {isOffline ? (
          <div className="no-print bg-amber-50 dark:bg-amber-950/70 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Working offline — changes are cached locally and will sync when reconnected.</span>
          </div>
        ) : null}

        {/* Active View */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {route === 'dashboard' ? (
            <DashboardView
              profile={profile}
              invoices={invoices}
              customers={customers}
              products={products}
              loading={loadingData}
              onNavigate={setRoute}
              onNewInvoice={() => openNewInvoice()}
              onPreviewInvoice={(inv) => void openPreviewInvoice(inv)}
              onMarkPaid={(inv) => void handleInvoiceStatusChange(inv, 'paid')}
            />
          ) : null}

          {route === 'invoices' ? (
            <InvoiceHistoryView
              invoices={invoices}
              loading={loadingData}
              onNewInvoice={() => openNewInvoice()}
              onPreviewInvoice={(inv) => void openPreviewInvoice(inv)}
              onEditInvoice={(inv) => void openEditInvoice(inv)}
              onStatusChange={handleInvoiceStatusChange}
              onDeleteDraft={handleDeleteDraft}
            />
          ) : null}

          {route === 'create-invoice' ? (
            <InvoiceMakerView
              profile={profile}
              customers={customers}
              products={products}
              initialCustomer={invoiceCustomerPreset}
              editingInvoice={editingInvoice}
              editingItems={editingItems}
              entitlement={entitlement}
              onOpenPlans={() => setRoute('plans')}
              onSave={handleSaveInvoice}
              onCancel={() => {
                setEditingInvoice(null);
                setEditingItems([]);
                setRoute('invoices');
              }}
            />
          ) : null}

          {route === 'customers' ? (
            <CustomersView
              customers={customers}
              invoices={invoices}
              currency={profile.currency}
              loading={loadingData}
              onSave={handleSaveCustomer}
              onDelete={handleDeleteCustomer}
              onCreateInvoiceForCustomer={(c) => openNewInvoice(c)}
              onPreviewInvoice={(inv) => void openPreviewInvoice(inv)}
            />
          ) : null}

          {route === 'products' ? (
            <ProductsView
              products={products}
              currency={profile.currency}
              defaultTaxRate={profile.defaultTaxRate}
              loading={loadingData}
              onSave={handleSaveProduct}
              onDelete={handleDeleteProduct}
            />
          ) : null}

          {route === 'reports' ? (
            <ReportsView
              invoices={invoices}
              currency={profile.currency}
              loading={loadingData}
              entitlement={entitlement}
              onOpenPlans={() => setRoute('plans')}
            />
          ) : null}

          {route === 'plans' ? (
            <PlansView
              entitlement={entitlement}
              refreshingEntitlement={refreshingEntitlement}
              onRefreshEntitlement={() => refreshEntitlement(user.uid)}
              cloudBackups={cloudBackups}
              loadingBackups={loadingBackups}
              onCreateCloudBackup={handleCreateCloudBackup}
              onRestoreCloudBackup={handleRestoreCloudBackup}
              onDeleteCloudBackup={handleDeleteCloudBackup}
              supportTickets={supportTickets}
              loadingTickets={loadingTickets}
              onCreateSupportTicket={handleCreateSupportTicket}
            />
          ) : null}

          {route === 'settings' ? (
            <SettingsView
              profile={profile}
              customers={customers}
              products={products}
              invoices={invoices}
              entitlement={entitlement}
              onOpenPlans={() => setRoute('plans')}
              onUpdate={handleUpdateSettings}
              onExportBackup={handleExportBackup}
              onRestoreBackup={handleRestoreBackup}
              onSignOut={() => void handleSignOut()}
            />
          ) : null}
        </main>

        {/* Mobile Bottom Nav (6 compact tabs; Plans also accessible in mobile header and Settings) */}
        <nav
          className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white dark:bg-[#0B1628] border-t border-[#E2E8F0] dark:border-slate-800 grid grid-cols-6"
          aria-label="Mobile navigation"
        >
          {MOBILE_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              route === item.id ||
              (route === 'create-invoice' && item.id === 'invoices');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium cursor-pointer ${
                  active
                    ? 'text-[#2563EB] dark:text-[#60A5FA]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full">{item.mobileLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* PDF Preview Modal */}
      <PdfPreviewModal
        open={Boolean(previewInvoice)}
        invoice={previewInvoice}
        items={previewItems}
        loadingItems={loadingPreviewItems}
        profile={profile}
        onClose={() => setPreviewInvoice(null)}
        onMarkPaid={(inv) => void handleInvoiceStatusChange(inv, 'paid')}
        onEdit={(inv) => void openEditInvoice(inv)}
        onShareResult={(msg) => showToast(msg)}
      />

      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <NovaWorkspace />
    </ErrorBoundary>
  );
}
