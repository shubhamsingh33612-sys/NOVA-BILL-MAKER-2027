import React from 'react';
import { Download, Printer, Share2, CheckCircle2, Pencil } from 'lucide-react';
import type {
  BusinessProfile,
  Invoice,
  InvoiceItem,
  InvoiceTemplate,
} from '../types/models';
import { deriveEffectiveStatus } from '../lib/invoiceMath';
import { downloadInvoicePdf, shareInvoicePdf } from '../lib/pdfGenerator';
import { Button, Modal, SkeletonRows } from './ui/NovaPrimitives';
import { InvoicePreviewSheet } from './InvoicePreviewSheet';

export function PdfPreviewModal({
  open,
  invoice,
  items,
  loadingItems,
  profile,
  onClose,
  onMarkPaid,
  onEdit,
  onShareResult,
}: {
  open: boolean;
  invoice: Invoice | null;
  items: InvoiceItem[];
  loadingItems: boolean;
  profile: BusinessProfile;
  onClose: () => void;
  onMarkPaid: (invoice: Invoice) => void;
  onEdit: (invoice: Invoice) => void;
  onShareResult: (msg: string) => void;
}) {
  const [templateOverride, setTemplateOverride] = React.useState<InvoiceTemplate | null>(null);

  React.useEffect(() => {
    setTemplateOverride(null);
  }, [invoice?.id]);

  if (!invoice) return null;

  const effectiveStatus = deriveEffectiveStatus(invoice);
  const viewInvoice: Invoice = templateOverride
    ? { ...invoice, template: templateOverride }
    : invoice;

  const handleShare = async () => {
    try {
      const result = await shareInvoicePdf(viewInvoice, items, profile);
      onShareResult(
        result === 'shared'
          ? `Shared ${invoice.invoiceNumber}.pdf`
          : `Saved ${invoice.invoiceNumber}.pdf for sharing`,
      );
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <Modal
      open={open}
      title={`Invoice ${invoice.invoiceNumber}`}
      subtitle={`Customer: ${invoice.customerName}`}
      maxWidth="max-w-4xl"
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Actions Bar */}
        <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-slate-800">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B1628] rounded-lg w-fit">
            {(['modern', 'classic', 'minimal'] as InvoiceTemplate[]).map((tpl) => {
              const active = (templateOverride ?? invoice.template) === tpl;
              return (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => setTemplateOverride(tpl)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#2563EB] text-[#0B1B34] dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tpl}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {effectiveStatus === 'draft' || effectiveStatus === 'sent' || effectiveStatus === 'overdue' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  onClose();
                  onEdit(invoice);
                }}
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </Button>
            ) : null}
            {effectiveStatus === 'sent' || effectiveStatus === 'overdue' ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => onMarkPaid(invoice)}
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Mark paid
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.print()}
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loadingItems}
              onClick={() => void handleShare()}
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={loadingItems}
              onClick={() => downloadInvoicePdf(viewInvoice, items, profile)}
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </Button>
          </div>
        </div>

        {loadingItems ? (
          <SkeletonRows rows={6} />
        ) : (
          <InvoicePreviewSheet invoice={viewInvoice} items={items} profile={profile} />
        )}
      </div>
    </Modal>
  );
}
