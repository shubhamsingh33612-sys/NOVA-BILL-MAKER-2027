import React from 'react';
import { Plus, Search, Pencil, Trash2, Users, History, FilePlus2, Eye } from 'lucide-react';
import {
  formatMoney,
  type CurrencyCode,
  type Customer,
  type Invoice,
} from '../types/models';
import { deriveEffectiveStatus, roundCurrency } from '../lib/invoiceMath';
import {
  Button,
  ConfirmModal,
  EmptyState,
  Field,
  inputClass,
  Modal,
  SkeletonRows,
  StatusText,
} from './ui/NovaPrimitives';

export function CustomersView({
  customers,
  invoices,
  currency,
  loading,
  onSave,
  onDelete,
  onCreateInvoiceForCustomer,
  onPreviewInvoice,
}: {
  customers: Customer[];
  invoices: Invoice[];
  currency: CurrencyCode;
  loading: boolean;
  onSave: (
    data: Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<void>;
  onDelete: (customer: Customer) => Promise<void>;
  onCreateInvoiceForCustomer: (customer: Customer) => void;
  onPreviewInvoice: (invoice: Invoice) => void;
}) {
  const [search, setSearch] = React.useState('');
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Customer | null>(null);
  const [historyCustomer, setHistoryCustomer] = React.useState<Customer | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<Customer | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [name, setName] = React.useState('');
  const [company, setCompany] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [taxId, setTaxId] = React.useState('');
  const [notes, setNotes] = React.useState('');

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      [c.name, c.company, c.email, c.phone].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [customers, search]);

  const invoiceStatsByCustomer = React.useMemo(() => {
    const map = new Map<string, { count: number; total: number; pending: number }>();
    for (const inv of invoices) {
      const status = deriveEffectiveStatus(inv);
      if (status === 'cancelled') continue;
      const cur = map.get(inv.customerId) ?? { count: 0, total: 0, pending: 0 };
      cur.count += 1;
      if (status !== 'draft') {
        cur.total = roundCurrency(cur.total + inv.total);
      }
      if (status === 'sent' || status === 'overdue') {
        cur.pending = roundCurrency(cur.pending + Math.max(0, inv.total - inv.amountPaid));
      }
      map.set(inv.customerId, cur);
    }
    return map;
  }, [invoices]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setAddress('');
    setTaxId('');
    setNotes('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setCompany(c.company ?? '');
    setEmail(c.email);
    setPhone(c.phone ?? '');
    setAddress(c.address ?? '');
    setTaxId(c.taxId ?? '');
    setNotes(c.notes ?? '');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Customer name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          name: name.trim(),
          company: company.trim(),
          email: email.trim(),
          phone: phone.trim(),
          address: address.trim(),
          taxId: taxId.trim(),
          notes: notes.trim(),
        },
        editing?.id,
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setSaving(false);
    }
  };

  const historyInvoices = historyCustomer
    ? invoices.filter((inv) => inv.customerId === historyCustomer.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
            Customers
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {customers.length} saved contact{customers.length === 1 ? '' : 's'}
          </p>
        </div>
        <Button onClick={openAdd}>
          <Plus className="w-4 h-4" />
          Add customer
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, company, email, or phone..."
          className={`${inputClass} pl-9`}
        />
      </div>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-5 h-5" />}
          title={search ? 'No matching customers' : 'No customers added yet'}
          description={
            search
              ? 'Try another name, company, or email search.'
              : 'Add your first client to reuse billing addresses and view invoice history.'
          }
          action={
            !search ? (
              <Button onClick={openAdd} size="sm">
                <Plus className="w-4 h-4" />
                Add customer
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
                  <th className="text-left font-medium py-3 px-4">Customer</th>
                  <th className="text-left font-medium py-3 px-4 hidden md:table-cell">Contact</th>
                  <th className="text-right font-medium py-3 px-4">Invoices</th>
                  <th className="text-right font-medium py-3 px-4">Total billed</th>
                  <th className="text-right font-medium py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {filtered.map((c) => {
                  const stats = invoiceStatsByCustomer.get(c.id) ?? {
                    count: 0,
                    total: 0,
                    pending: 0,
                  };
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-[#0B1B34] dark:text-white">{c.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {[c.company, c.taxId ? `Tax ID: ${c.taxId}` : '']
                            .filter(Boolean)
                            .join(' · ') || c.email || '—'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 hidden md:table-cell text-xs text-slate-600 dark:text-slate-300">
                        <p>{c.email || '—'}</p>
                        {c.phone ? <p className="text-slate-500 dark:text-slate-400">{c.phone}</p> : null}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {stats.count}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <p className="font-mono tabular-nums font-semibold text-[#0B1B34] dark:text-white">
                          {formatMoney(stats.total, currency)}
                        </p>
                        {stats.pending > 0 ? (
                          <p className="text-xs font-mono tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                            {formatMoney(stats.pending, currency)} due
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onCreateInvoiceForCustomer(c)}
                            title="New invoice"
                            aria-label={`Create invoice for ${c.name}`}
                            className="p-1.5 rounded-md text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#EFF6FF] dark:hover:bg-blue-950/60 cursor-pointer"
                          >
                            <FilePlus2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistoryCustomer(c)}
                            title="Invoice history"
                            aria-label={`Invoice history for ${c.name}`}
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            title="Edit customer"
                            aria-label={`Edit ${c.name}`}
                            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(c)}
                            title="Delete customer"
                            aria-label={`Delete ${c.name}`}
                            className="p-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit customer' : 'Add customer'}
        subtitle="Only store information needed for accurate billing."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : null}
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Customer name" required>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name or contact"
                className={inputClass}
              />
            </Field>
            <Field label="Company">
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Company name"
                className={inputClass}
              />
            </Field>
            <Field label="Email">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="billing@client.com"
                className={inputClass}
              />
            </Field>
            <Field label="Phone">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Billing address">
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Street, city, state, postal code"
              className={inputClass}
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Tax ID / VAT">
              <input
                type="text"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="Optional"
                className={inputClass}
              />
            </Field>
            <Field label="Internal note">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional billing note"
                className={inputClass}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Add customer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Customer Invoice History Modal */}
      <Modal
        open={Boolean(historyCustomer)}
        title={historyCustomer ? `${historyCustomer.name} — Invoice history` : 'Invoice history'}
        subtitle={historyCustomer?.company || historyCustomer?.email}
        maxWidth="max-w-2xl"
        onClose={() => setHistoryCustomer(null)}
      >
        {historyInvoices.length === 0 ? (
          <EmptyState
            icon={<History className="w-5 h-5" />}
            title="No invoices for this customer"
            description="Create an invoice directly for this client to start tracking payments."
            action={
              historyCustomer ? (
                <Button
                  size="sm"
                  onClick={() => {
                    const target = historyCustomer;
                    setHistoryCustomer(null);
                    onCreateInvoiceForCustomer(target);
                  }}
                >
                  <FilePlus2 className="w-4 h-4" />
                  Create invoice
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800 border border-[#E2E8F0] dark:border-slate-800 rounded-lg overflow-hidden">
              {historyInvoices.map((inv) => {
                const status = deriveEffectiveStatus(inv);
                return (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-4 px-4 py-3 bg-white dark:bg-[#0B1628]"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-[#0B1B34] dark:text-white">
                        {inv.invoiceNumber}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {inv.issueDate} · Due {inv.dueDate}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <StatusText status={status} />
                      <span className="font-mono tabular-nums text-sm font-semibold text-[#0B1B34] dark:text-white">
                        {formatMoney(inv.total, inv.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setHistoryCustomer(null);
                          onPreviewInvoice(inv);
                        }}
                        aria-label={`Preview ${inv.invoiceNumber}`}
                        className="p-1.5 rounded-md text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#EFF6FF] dark:hover:bg-blue-950/60 cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete customer?"
        description={
          confirmDelete
            ? `Remove "${confirmDelete.name}" from your customer directory? Past invoices keep their snapshot billing details.`
            : ''
        }
        confirmLabel="Delete customer"
        busy={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={async () => {
          if (!confirmDelete) return;
          setDeleting(true);
          try {
            await onDelete(confirmDelete);
            setConfirmDelete(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
    </div>
  );
}
