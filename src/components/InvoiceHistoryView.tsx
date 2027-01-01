import React from 'react';
import {
  Plus,
  Search,
  Eye,
  Pencil,
  CheckCircle2,
  Ban,
  Trash2,
  Download,
  FileText,
} from 'lucide-react';
import {
  formatMoney,
  type Invoice,
  type InvoiceStatus,
} from '../types/models';
import { deriveEffectiveStatus, invoicesToCsv, roundCurrency } from '../lib/invoiceMath';
import { Button, ConfirmModal, EmptyState, inputClass, SkeletonRows, StatusText } from './ui/NovaPrimitives';

const FILTER_OPTIONS: { id: 'all' | InvoiceStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'sent', label: 'Sent' },
  { id: 'paid', label: 'Paid' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'cancelled', label: 'Cancelled' },
];

export function InvoiceHistoryView({
  invoices,
  loading,
  onNewInvoice,
  onPreviewInvoice,
  onEditInvoice,
  onStatusChange,
  onDeleteDraft,
}: {
  invoices: Invoice[];
  loading: boolean;
  onNewInvoice: () => void;
  onPreviewInvoice: (invoice: Invoice) => void;
  onEditInvoice: (invoice: Invoice) => void;
  onStatusChange: (invoice: Invoice, status: InvoiceStatus) => Promise<void>;
  onDeleteDraft: (invoice: Invoice) => Promise<void>;
}) {
  const [filter, setFilter] = React.useState<'all' | InvoiceStatus>('all');
  const [search, setSearch] = React.useState('');
  const [pendingAction, setPendingAction] = React.useState<{
    type: 'cancel' | 'delete';
    invoice: Invoice;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      const effective = deriveEffectiveStatus(inv);
      if (filter !== 'all' && effective !== filter) return false;
      if (!q) return true;
      return [inv.invoiceNumber, inv.customerName, inv.customerCompany, inv.itemsSummary].some(
        (v) => v?.toLowerCase().includes(q),
      );
    });
  }, [invoices, filter, search]);

  const handleExportCsv = () => {
    const csv = invoicesToCsv(filtered);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nova-invoices-${new Date().toISOString().slice(0, 10)}.csv`;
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
            Invoices
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {filtered.length} of {invoices.length} invoice{invoices.length === 1 ? '' : 's'} shown
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
          >
            <Download className="w-4 h-4" />
            Export CSV
          </Button>
          <Button onClick={onNewInvoice}>
            <Plus className="w-4 h-4" />
            Create invoice
          </Button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0F1E36] rounded-lg overflow-x-auto max-w-full border border-transparent dark:border-slate-800">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filter === opt.id
                  ? 'bg-white dark:bg-[#2563EB] text-[#0B1B34] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1B34] dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search number, customer, item..."
            className={`${inputClass} pl-9`}
          />
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" />}
          title={search || filter !== 'all' ? 'No matching invoices' : 'No invoices created yet'}
          description={
            search || filter !== 'all'
              ? 'Adjust your status filter or search query to see other invoices.'
              : 'Create your first invoice to begin tracking revenue, payments, and PDFs.'
          }
          action={
            !search && filter === 'all' ? (
              <Button size="sm" onClick={onNewInvoice}>
                <Plus className="w-4 h-4" />
                Create invoice
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white dark:bg-[#0F1E36] border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0B1628] text-xs text-slate-500 dark:text-slate-400">
                  <th className="text-left font-medium py-3 px-4">Invoice</th>
                  <th className="text-left font-medium py-3 px-4">Customer</th>
                  <th className="text-left font-medium py-3 px-4 hidden lg:table-cell">Dates</th>
                  <th className="text-left font-medium py-3 px-4">Status</th>
                  <th className="text-right font-medium py-3 px-4">Total / Due</th>
                  <th className="text-right font-medium py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {filtered.map((inv) => {
                  const status = deriveEffectiveStatus(inv);
                  const balance = roundCurrency(Math.max(0, inv.total - inv.amountPaid));
                  const editable = status === 'draft' || status === 'sent' || status === 'overdue';
                  return (
                    <tr
                      key={inv.id}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-mono text-xs font-semibold text-[#0B1B34] dark:text-white">
                          {inv.invoiceNumber}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                          {inv.itemsSummary}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-[#0B1B34] dark:text-white truncate max-w-[200px]">
                          {inv.customerName}
                        </p>
                        {inv.customerCompany ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                            {inv.customerCompany}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 hidden lg:table-cell whitespace-nowrap text-xs font-mono text-slate-500 dark:text-slate-400">
                        <p>Issued {inv.issueDate}</p>
                        <p>Due {inv.dueDate}</p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusText status={status} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <p className="font-mono tabular-nums font-semibold text-[#0B1B34] dark:text-white">
                          {formatMoney(inv.total, inv.currency)}
                        </p>
                        {status !== 'paid' && status !== 'cancelled' && balance > 0 ? (
                          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatMoney(balance, inv.currency)} due
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onPreviewInvoice(inv)}
                            title="Preview & PDF"
                            aria-label={`Preview ${inv.invoiceNumber}`}
                            className="p-1.5 rounded-md text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#EFF6FF] dark:hover:bg-blue-950/60 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {editable ? (
                            <button
                              type="button"
                              onClick={() => onEditInvoice(inv)}
                              title="Edit invoice"
                              aria-label={`Edit ${inv.invoiceNumber}`}
                              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          ) : null}
                          {status === 'sent' || status === 'overdue' || status === 'draft' ? (
                            <button
                              type="button"
                              onClick={() => void onStatusChange(inv, 'paid')}
                              title="Mark as paid"
                              aria-label={`Mark ${inv.invoiceNumber} as paid`}
                              className="p-1.5 rounded-md text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          ) : null}
                          {status !== 'cancelled' && status !== 'draft' ? (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ type: 'cancel', invoice: inv })}
                              title="Cancel invoice"
                              aria-label={`Cancel ${inv.invoiceNumber}`}
                              className="p-1.5 rounded-md text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/60 cursor-pointer"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          ) : null}
                          {status === 'draft' ? (
                            <button
                              type="button"
                              onClick={() => setPendingAction({ type: 'delete', invoice: inv })}
                              title="Delete draft"
                              aria-label={`Delete draft ${inv.invoiceNumber}`}
                              className="p-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingAction)}
        title={pendingAction?.type === 'cancel' ? 'Cancel invoice?' : 'Delete draft invoice?'}
        description={
          pendingAction?.type === 'cancel'
            ? `Cancel ${pendingAction.invoice.invoiceNumber}? Cancelled invoices are permanently locked for audit integrity.`
            : pendingAction
              ? `Permanently delete draft ${pendingAction.invoice.invoiceNumber}?`
              : ''
        }
        confirmLabel={pendingAction?.type === 'cancel' ? 'Cancel invoice' : 'Delete draft'}
        busy={busy}
        onCancel={() => setPendingAction(null)}
        onConfirm={async () => {
          if (!pendingAction) return;
          setBusy(true);
          try {
            if (pendingAction.type === 'cancel') {
              await onStatusChange(pendingAction.invoice, 'cancelled');
            } else {
              await onDeleteDraft(pendingAction.invoice);
            }
            setPendingAction(null);
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
