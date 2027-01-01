import React from 'react';
import { Download, Lock, RefreshCw } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  formatMoney,
  type CurrencyCode,
  type Invoice,
  type InvoiceStatus,
  type SubscriptionEntitlement,
} from '../types/models';
import { deriveEffectiveStatus, invoicesToCsv, roundCurrency } from '../lib/invoiceMath';
import { fetchServerAdvancedAnalytics, type ServerAnalyticsResult } from '../lib/subscription';
import { Button, SkeletonRows, StatusText } from './ui/NovaPrimitives';

const STATUS_COLORS: Record<InvoiceStatus, string> = {
  paid: '#16A34A',
  sent: '#2563EB',
  draft: '#94A3B8',
  overdue: '#DC2626',
  cancelled: '#CBD5E1',
};

export function ReportsView({
  invoices,
  currency,
  loading,
  entitlement,
  onOpenPlans,
}: {
  invoices: Invoice[];
  currency: CurrencyCode;
  loading: boolean;
  entitlement: SubscriptionEntitlement;
  onOpenPlans: () => void;
}) {
  const [selectedYear, setSelectedYear] = React.useState(String(new Date().getFullYear()));
  const [advanced, setAdvanced] = React.useState<ServerAnalyticsResult | null>(null);
  const [advancedLoading, setAdvancedLoading] = React.useState(false);
  const [advancedError, setAdvancedError] = React.useState<string | null>(null);

  const loadAdvanced = React.useCallback(async () => {
    if (!entitlement.isPremium) {
      setAdvanced(null);
      return;
    }
    setAdvancedLoading(true);
    setAdvancedError(null);
    try {
      const data = await fetchServerAdvancedAnalytics(selectedYear);
      setAdvanced(data);
    } catch (err) {
      setAdvancedError(err instanceof Error ? err.message : 'Unable to load advanced analytics.');
      setAdvanced(null);
    } finally {
      setAdvancedLoading(false);
    }
  }, [entitlement.isPremium, selectedYear]);

  React.useEffect(() => {
    void loadAdvanced();
  }, [loadAdvanced]);

  const availableYears = React.useMemo(() => {
    const years = new Set<string>([String(new Date().getFullYear())]);
    for (const inv of invoices) {
      years.add(inv.issueDate.slice(0, 4));
    }
    return Array.from(years).sort().reverse();
  }, [invoices]);

  const yearInvoices = React.useMemo(
    () => invoices.filter((inv) => inv.issueDate.startsWith(selectedYear)),
    [invoices, selectedYear],
  );

  const summary = React.useMemo(() => {
    let billed = 0;
    let collected = 0;
    let pending = 0;
    let taxTotal = 0;
    const byStatus: Record<InvoiceStatus, { count: number; amount: number }> = {
      paid: { count: 0, amount: 0 },
      sent: { count: 0, amount: 0 },
      draft: { count: 0, amount: 0 },
      overdue: { count: 0, amount: 0 },
      cancelled: { count: 0, amount: 0 },
    };

    for (const inv of yearInvoices) {
      const s = deriveEffectiveStatus(inv);
      byStatus[s].count += 1;
      byStatus[s].amount = roundCurrency(byStatus[s].amount + inv.total);
      if (s === 'cancelled' || s === 'draft') continue;
      billed += inv.total;
      taxTotal += inv.taxAmount;
      if (s === 'paid') {
        collected += inv.total;
      } else {
        collected += inv.amountPaid;
        pending += Math.max(0, inv.total - inv.amountPaid);
      }
    }

    return {
      billed: roundCurrency(billed),
      collected: roundCurrency(collected),
      pending: roundCurrency(pending),
      taxTotal: roundCurrency(taxTotal),
      byStatus,
    };
  }, [yearInvoices]);

  const monthlySeries = React.useMemo(() => {
    const months = Array.from({ length: 12 }, (_, idx) => {
      const d = new Date(Number(selectedYear), idx, 1);
      return {
        month: d.toLocaleDateString('en-US', { month: 'short' }),
        billed: 0,
        collected: 0,
        pending: 0,
      };
    });

    for (const inv of yearInvoices) {
      const s = deriveEffectiveStatus(inv);
      if (s === 'cancelled' || s === 'draft') continue;
      const monthIdx = Math.max(0, Math.min(11, Number(inv.issueDate.slice(5, 7)) - 1));
      months[monthIdx].billed = roundCurrency(months[monthIdx].billed + inv.total);
      if (s === 'paid') {
        months[monthIdx].collected = roundCurrency(months[monthIdx].collected + inv.total);
      } else {
        months[monthIdx].collected = roundCurrency(months[monthIdx].collected + inv.amountPaid);
        months[monthIdx].pending = roundCurrency(
          months[monthIdx].pending + Math.max(0, inv.total - inv.amountPaid),
        );
      }
    }
    return months;
  }, [yearInvoices, selectedYear]);

  const pieData = React.useMemo(
    () =>
      (Object.keys(summary.byStatus) as InvoiceStatus[])
        .filter((s) => summary.byStatus[s].count > 0)
        .map((s) => ({
          name: s.charAt(0).toUpperCase() + s.slice(1),
          status: s,
          value: summary.byStatus[s].count,
        })),
    [summary.byStatus],
  );

  const pendingList = React.useMemo(
    () =>
      yearInvoices
        .filter((inv) => {
          const s = deriveEffectiveStatus(inv);
          return s === 'sent' || s === 'overdue';
        })
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [yearInvoices],
  );

  const exportCsv = () => {
    const csv = invoicesToCsv(yearInvoices);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nova-report-${selectedYear}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
            Reports
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Sales, invoice breakdown, and pending payment summaries for {selectedYear}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(e.target.value)}
            aria-label="Report year"
            className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-[#0F1E36] px-3 py-2 text-sm text-[#0B1B34] dark:text-white font-mono"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <Button variant="outline" onClick={exportCsv} disabled={yearInvoices.length === 0}>
            <Download className="w-4 h-4" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E2E8F0] dark:border-slate-800 rounded-xl bg-white dark:bg-[#0F1E36] divide-y sm:divide-y-0 lg:divide-x divide-[#E2E8F0] dark:divide-slate-800 overflow-hidden">
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Gross billed</p>
          <p className="font-mono text-2xl font-semibold text-[#0B1B34] dark:text-white tabular-nums mt-1.5">
            {loading ? '—' : formatMoney(summary.billed, currency)}
          </p>
        </div>
        <div className="p-5 border-l lg:border-l-0 border-[#E2E8F0] dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Collected</p>
          <p className="font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums mt-1.5">
            {loading ? '—' : formatMoney(summary.collected, currency)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Outstanding</p>
          <p className="font-mono text-2xl font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums mt-1.5">
            {loading ? '—' : formatMoney(summary.pending, currency)}
          </p>
        </div>
        <div className="p-5 border-l lg:border-l-0 border-[#E2E8F0] dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tax billed</p>
          <p className="font-mono text-2xl font-semibold text-[#0B1B34] dark:text-white tabular-nums mt-1.5">
            {loading ? '—' : formatMoney(summary.taxTotal, currency)}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5">
          <h2 className="font-display text-base font-semibold text-[#0B1B34] dark:text-white mb-1">
            Monthly sales report
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Collected and pending revenue by issue month
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlySeries} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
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
                  formatter={(v: unknown) => formatMoney(Number(v) || 0, currency)}
                  contentStyle={{ borderRadius: '8px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                />
                <Bar dataKey="collected" name="Collected" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending" name="Pending" fill="#60A5FA" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl p-5 flex flex-col">
          <h2 className="font-display text-base font-semibold text-[#0B1B34] dark:text-white mb-1">
            Invoice status breakdown
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Count across all statuses in {selectedYear}
          </p>
          {pieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              No invoice data for {selectedYear}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={68}
                      paddingAngle={2}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.status} fill={STATUS_COLORS[entry.status]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 text-xs">
                {(Object.keys(summary.byStatus) as InvoiceStatus[]).map((s) => (
                  <div key={s} className="flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-sm inline-block"
                        style={{ backgroundColor: STATUS_COLORS[s] }}
                      />
                      <span className="capitalize text-slate-700 dark:text-slate-300">{s}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#0B1B34] dark:text-white">
                      {summary.byStatus[s].count} · {formatMoney(summary.byStatus[s].amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Pending Payments Report */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-[#0B1B34] dark:text-white">
            Pending payment report
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Unpaid and partially paid invoices ordered by due date
          </p>
        </div>
        {loading ? (
          <div className="p-5">
            <SkeletonRows rows={3} />
          </div>
        ) : pendingList.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No pending payments for {selectedYear}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0B1628] text-xs text-slate-500 dark:text-slate-400">
                  <th className="text-left font-medium py-2.5 px-4">Invoice</th>
                  <th className="text-left font-medium py-2.5 px-4">Customer</th>
                  <th className="text-left font-medium py-2.5 px-4">Due date</th>
                  <th className="text-left font-medium py-2.5 px-4">Status</th>
                  <th className="text-right font-medium py-2.5 px-4">Balance due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {pendingList.map((inv) => {
                  const status = deriveEffectiveStatus(inv);
                  const due = roundCurrency(Math.max(0, inv.total - inv.amountPaid));
                  return (
                    <tr key={inv.id}>
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0B1B34] dark:text-white">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3 px-4 text-[#0B1B34] dark:text-slate-100">
                        {inv.customerName}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                        {inv.dueDate}
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                        {formatMoney(due, inv.currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Advanced Reports & Analytics (Premium, server-computed) */}
      <section className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#0B1B34] dark:text-white">
              Advanced reports &amp; analytics
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Server-computed aging buckets, collection rate, tax liability, and customer concentration
            </p>
          </div>
          {entitlement.isPremium ? (
            <Button
              variant="outline"
              size="sm"
              disabled={advancedLoading}
              onClick={() => void loadAdvanced()}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${advancedLoading ? 'animate-spin' : ''}`} />
              Refresh analytics
            </Button>
          ) : null}
        </div>

        {!entitlement.isPremium ? (
          <div className="p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-[#2563EB] dark:text-[#60A5FA] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#0B1B34] dark:text-white">
                  Protected Premium feature
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xl">
                  Advanced aging analysis, revenue concentration, and tax liability breakdowns are computed on the server for active Premium subscribers. Your basic reports above remain free.
                </p>
              </div>
            </div>
            <Button variant="primary" size="sm" onClick={onOpenPlans}>
              View plans
            </Button>
          </div>
        ) : advancedError ? (
          <div className="p-5 text-xs text-red-700 dark:text-red-300 bg-red-50/70 dark:bg-red-950/40">
            {advancedError}
          </div>
        ) : advancedLoading && !advanced ? (
          <div className="p-5">
            <SkeletonRows rows={3} />
          </div>
        ) : advanced ? (
          <div className="p-5 space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-lg bg-[#F8FAFC] dark:bg-[#0B1628] border border-[#E2E8F0] dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Collection rate</p>
                <p className="font-mono text-xl font-semibold text-[#2563EB] dark:text-[#60A5FA] tabular-nums mt-1">
                  {advanced.summary.collectionRate}%
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#F8FAFC] dark:bg-[#0B1628] border border-[#E2E8F0] dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Avg invoice value</p>
                <p className="font-mono text-xl font-semibold text-[#0B1B34] dark:text-white tabular-nums mt-1">
                  {formatMoney(advanced.summary.averageInvoiceValue, currency)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#F8FAFC] dark:bg-[#0B1628] border border-[#E2E8F0] dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Total discounts</p>
                <p className="font-mono text-xl font-semibold text-[#0B1B34] dark:text-white tabular-nums mt-1">
                  {formatMoney(advanced.summary.totalDiscounted, currency)}
                </p>
              </div>
              <div className="p-4 rounded-lg bg-[#F8FAFC] dark:bg-[#0B1628] border border-[#E2E8F0] dark:border-slate-800">
                <p className="text-xs text-slate-500 dark:text-slate-400">Paid invoices</p>
                <p className="font-mono text-xl font-semibold text-[#0B1B34] dark:text-white tabular-nums mt-1">
                  {advanced.summary.paidInvoiceCount} / {advanced.summary.activeInvoiceCount}
                </p>
              </div>
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                  Receivables aging
                </h3>
                <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800 border border-[#E2E8F0] dark:border-slate-800 rounded-lg">
                  {[
                    { label: 'Current (not yet due)', bucket: advanced.aging.current },
                    { label: '1–30 days overdue', bucket: advanced.aging.days1to30 },
                    { label: '31–60 days overdue', bucket: advanced.aging.days31to60 },
                    { label: '61–90 days overdue', bucket: advanced.aging.days61to90 },
                    { label: '90+ days overdue', bucket: advanced.aging.days90plus },
                  ].map((row) => (
                    <div key={row.label} className="px-4 py-2.5 flex items-center justify-between text-xs">
                      <span className="text-slate-700 dark:text-slate-300">{row.label}</span>
                      <span className="font-mono tabular-nums text-[#0B1B34] dark:text-white">
                        {row.bucket.count} · {formatMoney(row.bucket.amount, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                  Tax liability breakdown
                </h3>
                <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800 border border-[#E2E8F0] dark:border-slate-800 rounded-lg">
                  {advanced.taxBreakdown.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      No taxable invoices for {selectedYear}.
                    </div>
                  ) : (
                    advanced.taxBreakdown.map((t) => (
                      <div key={`${t.label}-${t.rate}`} className="px-4 py-2.5 flex items-center justify-between text-xs">
                        <span className="text-slate-700 dark:text-slate-300">
                          {t.label} ({t.rate}%)
                        </span>
                        <span className="font-mono tabular-nums text-[#0B1B34] dark:text-white">
                          {formatMoney(t.taxAmount, currency)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {advanced.topCustomers.length > 0 ? (
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-3">
                  Top customer revenue concentration
                </h3>
                <div className="overflow-x-auto border border-[#E2E8F0] dark:border-slate-800 rounded-lg">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#F8FAFC] dark:bg-[#0B1628] border-b border-[#E2E8F0] dark:border-slate-800 text-slate-500 dark:text-slate-400">
                        <th className="text-left font-medium py-2 px-3">Customer</th>
                        <th className="text-right font-medium py-2 px-3">Invoices</th>
                        <th className="text-right font-medium py-2 px-3">Billed</th>
                        <th className="text-right font-medium py-2 px-3">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                      {advanced.topCustomers.map((c) => (
                        <tr key={c.name}>
                          <td className="py-2 px-3 text-[#0B1B34] dark:text-slate-100">{c.name}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{c.invoices}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">
                            {formatMoney(c.totalBilled, currency)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                            {c.revenueSharePct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
