import React from 'react';
import {
  Plus,
  Users,
  Package,
  FileText,
  Eye,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  formatMoney,
  type AppRoute,
  type BusinessProfile,
  type Customer,
  type Invoice,
  type Product,
} from '../types/models';
import { deriveEffectiveStatus, roundCurrency } from '../lib/invoiceMath';
import { Button, EmptyState, SkeletonRows, StatusText } from './ui/NovaPrimitives';

function buildMonthlySummary(invoices: Invoice[]) {
  const map = new Map<string, { month: string; paid: number; pending: number }>();
  const now = new Date();

  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { month: 'short' });
    map.set(key, { month: label, paid: 0, pending: 0 });
  }

  for (const inv of invoices) {
    const status = deriveEffectiveStatus(inv);
    if (status === 'cancelled' || status === 'draft') continue;
    const key = inv.issueDate.slice(0, 7);
    const bucket = map.get(key);
    if (!bucket) continue;
    if (status === 'paid') {
      bucket.paid = roundCurrency(bucket.paid + inv.total);
    } else {
      bucket.paid = roundCurrency(bucket.paid + inv.amountPaid);
      bucket.pending = roundCurrency(bucket.pending + Math.max(0, inv.total - inv.amountPaid));
    }
  }

  return Array.from(map.values());
}

export function DashboardView({
  profile,
  invoices,
  customers,
  products,
  loading,
  onNavigate,
  onNewInvoice,
  onPreviewInvoice,
  onMarkPaid,
}: {
  profile: BusinessProfile;
  invoices: Invoice[];
  customers: Customer[];
  products: Product[];
  loading: boolean;
  onNavigate: (route: AppRoute) => void;
  onNewInvoice: () => void;
  onPreviewInvoice: (invoice: Invoice) => void;
  onMarkPaid: (invoice: Invoice) => void;
}) {
  const activeInvoices = React.useMemo(
    () => invoices.filter((inv) => deriveEffectiveStatus(inv) !== 'cancelled'),
    [invoices],
  );

  const metrics = React.useMemo(() => {
    let totalSales = 0;
    let pendingPayments = 0;
    let overdueCount = 0;
    let thisMonthSales = 0;
    const monthPrefix = new Date().toISOString().slice(0, 7);

    for (const inv of activeInvoices) {
      const status = deriveEffectiveStatus(inv);
      if (status !== 'draft') {
        totalSales += inv.total;
        if (inv.issueDate.startsWith(monthPrefix)) {
          thisMonthSales += inv.total;
        }
      }
      if (status === 'sent' || status === 'overdue') {
        pendingPayments += Math.max(0, inv.total - inv.amountPaid);
      }
      if (status === 'overdue') overdueCount += 1;
    }

    return {
      totalInvoices: invoices.length,
      totalSales: roundCurrency(totalSales),
      pendingPayments: roundCurrency(pendingPayments),
      overdueCount,
      thisMonthSales: roundCurrency(thisMonthSales),
    };
  }, [activeInvoices, invoices.length]);

  const monthlyData = React.useMemo(() => buildMonthlySummary(invoices), [invoices]);
  const recent = invoices.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
            {profile.businessName}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {customers.length} customers · {products.length} catalog items · Currency {profile.currency}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button variant="outline" size="md" onClick={() => onNavigate('customers')}>
            <Users className="w-4 h-4" />
            Add customer
          </Button>
          <Button variant="primary" size="md" onClick={onNewInvoice}>
            <Plus className="w-4 h-4" />
            Create invoice
          </Button>
        </div>
      </div>

      {/* KPI Row - Full-width single elevation */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E2E8F0] dark:border-slate-800 rounded-xl bg-white dark:bg-[#0F1E36] divide-y sm:divide-y-0 lg:divide-x divide-[#E2E8F0] dark:divide-slate-800 overflow-hidden">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total invoices
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#0B1B34] dark:text-white tabular-nums mt-2">
            {loading ? '—' : metrics.totalInvoices}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {activeInvoices.length} active records
          </p>
        </div>

        <div className="p-5 border-l lg:border-l-0 border-[#E2E8F0] dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total sales
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#0B1B34] dark:text-white tabular-nums mt-2 truncate">
            {loading ? '—' : formatMoney(metrics.totalSales, profile.currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Issued &amp; paid invoices
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending payments
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums mt-2 truncate">
            {loading ? '—' : formatMoney(metrics.pendingPayments, profile.currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {metrics.overdueCount > 0 ? `${metrics.overdueCount} overdue` : 'None overdue'}
          </p>
        </div>

        <div className="p-5 border-l lg:border-l-0 border-[#E2E8F0] dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            This month
          </p>
          <p className="font-mono text-2xl sm:text-3xl font-semibold text-[#0B1B34] dark:text-white tabular-nums mt-2 truncate">
            {loading ? '—' : formatMoney(metrics.thisMonthSales, profile.currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Billed in current month
          </p>
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Monthly Summary Chart */}
        <section className="lg:col-span-5 bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1B34] dark:text-white">
                Monthly summary
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Collected vs. pending over 6 months
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Reports
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="h-60 w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) =>
                    formatMoney(Number(value) || 0, profile.currency)
                  }
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="paid" name="Collected" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" name="Pending" fill="#60A5FA" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Recent Invoices */}
        <section className="lg:col-span-7 bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1B34] dark:text-white">
                Recent invoices
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest activity across your ledger
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('invoices')}
              className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              View all
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {loading ? (
            <SkeletonRows rows={4} />
          ) : recent.length === 0 ? (
            <EmptyState
              icon={<FileText className="w-5 h-5" />}
              title="No invoices yet"
              description="Create your first invoice with automatic numbering, tax calculation, and PDF export."
              action={
                <Button onClick={onNewInvoice} size="sm">
                  <Plus className="w-4 h-4" />
                  Create first invoice
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="text-left font-medium py-2 pr-3">Invoice</th>
                    <th className="text-left font-medium py-2 px-3">Customer</th>
                    <th className="text-left font-medium py-2 px-3 hidden sm:table-cell">Status</th>
                    <th className="text-right font-medium py-2 px-3">Total</th>
                    <th className="text-right font-medium py-2 pl-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                  {recent.map((inv) => {
                    const status = deriveEffectiveStatus(inv);
                    return (
                      <tr
                        key={inv.id}
                        className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <p className="font-mono text-xs font-semibold text-[#0B1B34] dark:text-white">
                            {inv.invoiceNumber}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                            {inv.issueDate}
                          </p>
                        </td>
                        <td className="py-3 px-3 min-w-[140px]">
                          <p className="font-medium text-[#0B1B34] dark:text-slate-100 truncate max-w-[180px]">
                            {inv.customerName}
                          </p>
                          <div className="sm:hidden mt-0.5">
                            <StatusText status={status} />
                          </div>
                        </td>
                        <td className="py-3 px-3 hidden sm:table-cell whitespace-nowrap">
                          <StatusText status={status} />
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#0B1B34] dark:text-white whitespace-nowrap">
                          {formatMoney(inv.total, inv.currency)}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {status === 'sent' || status === 'overdue' ? (
                              <button
                                type="button"
                                onClick={() => onMarkPaid(inv)}
                                title="Mark as paid"
                                aria-label={`Mark ${inv.invoiceNumber} as paid`}
                                className="p-1.5 rounded-md text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60 transition-colors cursor-pointer"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => onPreviewInvoice(inv)}
                              title="Preview PDF"
                              aria-label={`Preview ${inv.invoiceNumber}`}
                              className="p-1.5 rounded-md text-slate-600 hover:text-[#2563EB] hover:bg-[#EFF6FF] dark:text-slate-300 dark:hover:text-[#60A5FA] dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Quick Actions Strip */}
      <div className="grid sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={onNewInvoice}
          className="text-left p-4 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#0F1E36] hover:border-[#2563EB]/50 transition-colors flex items-center gap-3 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#0B1B34] dark:text-white">New invoice</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto-number &amp; generate PDF
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left p-4 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#0F1E36] hover:border-[#2563EB]/50 transition-colors flex items-center gap-3 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#0B1B34] dark:text-white">Customers</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage directory &amp; billing history
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="text-left p-4 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-[#0F1E36] hover:border-[#2563EB]/50 transition-colors flex items-center gap-3 cursor-pointer"
        >
          <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] dark:bg-blue-950/60 text-[#2563EB] dark:text-[#60A5FA] flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-semibold text-[#0B1B34] dark:text-white">Products</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Update prices &amp; service items
            </p>
          </div>
        </button>
      </div>
    </div>
  );
}
