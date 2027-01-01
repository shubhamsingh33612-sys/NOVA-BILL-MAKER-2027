import React from 'react';
import { Plus, Search, Pencil, Trash2, Package } from 'lucide-react';
import { formatMoney, type CurrencyCode, type Product } from '../types/models';
import {
  Button,
  ConfirmModal,
  EmptyState,
  Field,
  inputClass,
  Modal,
  SkeletonRows,
} from './ui/NovaPrimitives';

export function ProductsView({
  products,
  currency,
  defaultTaxRate,
  loading,
  onSave,
  onDelete,
}: {
  products: Product[];
  currency: CurrencyCode;
  defaultTaxRate: number;
  loading: boolean;
  onSave: (
    data: Omit<Product, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<void>;
  onDelete: (product: Product) => Promise<void>;
}) {
  const [search, setSearch] = React.useState('');
  const [modalOpen, setModalOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Product | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<Product | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [sku, setSku] = React.useState('');
  const [unitPrice, setUnitPrice] = React.useState('');
  const [unit, setUnit] = React.useState('unit');
  const [taxRate, setTaxRate] = React.useState(String(defaultTaxRate));

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) =>
      [p.name, p.description, p.sku, p.unit].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [products, search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setSku('');
    setUnitPrice('');
    setUnit('hr');
    setTaxRate(String(defaultTaxRate));
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setName(p.name);
    setDescription(p.description ?? '');
    setSku(p.sku ?? '');
    setUnitPrice(String(p.unitPrice));
    setUnit(p.unit);
    setTaxRate(String(p.defaultTaxRate));
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number(unitPrice);
    const parsedTax = Number(taxRate);
    if (!name.trim()) {
      setError('Product or service name is required.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('Unit price must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(parsedTax) || parsedTax < 0 || parsedTax > 100) {
      setError('Tax rate must be between 0 and 100.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          name: name.trim(),
          description: description.trim(),
          sku: sku.trim(),
          unitPrice: parsedPrice,
          unit: unit.trim() || 'unit',
          defaultTaxRate: parsedTax,
        },
        editing?.id,
      );
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B1B34] dark:text-white tracking-tight">
            Products &amp; services
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {products.length} reusable catalog item{products.length === 1 ? '' : 's'}
          </p>
        </div>
        <Button onClick={openAdd}>
          <Plus className="w-4 h-4" />
          Add item
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product name, SKU, or description..."
          className={`${inputClass} pl-9`}
        />
      </div>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="w-5 h-5" />}
          title={search ? 'No matching items' : 'Your catalog is empty'}
          description={
            search
              ? 'Try clearing your search filter.'
              : 'Save frequently billed services or products to insert them into invoices in one click.'
          }
          action={
            !search ? (
              <Button onClick={openAdd} size="sm">
                <Plus className="w-4 h-4" />
                Add first item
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
                  <th className="text-left font-medium py-3 px-4">Item</th>
                  <th className="text-left font-medium py-3 px-4 hidden md:table-cell">SKU</th>
                  <th className="text-right font-medium py-3 px-4">Unit price</th>
                  <th className="text-right font-medium py-3 px-4 hidden sm:table-cell">Default tax</th>
                  <th className="text-right font-medium py-3 px-4">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-slate-800">
                {filtered.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#0B1B34] dark:text-white">{p.name}</p>
                      {p.description ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 max-w-md">
                          {p.description}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3.5 px-4 hidden md:table-cell font-mono text-xs text-slate-500 dark:text-slate-400">
                      {p.sku || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#0B1B34] dark:text-white whitespace-nowrap">
                      {formatMoney(p.unitPrice, currency)}
                      <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                        {' '}/ {p.unit}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right hidden sm:table-cell font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {p.defaultTaxRate}%
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit item"
                          aria-label={`Edit ${p.name}`}
                          className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(p)}
                          title="Delete item"
                          aria-label={`Delete ${p.name}`}
                          className="p-1.5 rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit product or service' : 'Add product or service'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? (
            <div className="rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          ) : null}
          <Field label="Name" required>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. UI Design Sprint"
              className={inputClass}
            />
          </Field>
          <Field label="Description">
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Included deliverables or specification"
              className={inputClass}
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={`Unit price (${currency})`} required>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                placeholder="0.00"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </Field>
            <Field label="Unit">
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="hr, day, unit, license"
                className={inputClass}
              />
            </Field>
            <Field label="SKU / Code">
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Optional"
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label="Default tax rate (%)">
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
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : editing ? 'Save changes' : 'Add item'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete product or service?"
        description={
          confirmDelete
            ? `Remove "${confirmDelete.name}" from your catalog? Existing invoices containing this item are unaffected.`
            : ''
        }
        confirmLabel="Delete item"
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
