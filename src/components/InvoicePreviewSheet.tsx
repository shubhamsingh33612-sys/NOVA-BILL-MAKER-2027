import { formatMoney, type BusinessProfile, type Invoice, type InvoiceItem } from '../types/models';
import { deriveEffectiveStatus, roundCurrency } from '../lib/invoiceMath';
import { BrandLogo } from './ui/NovaPrimitives';

export function InvoicePreviewSheet({
  invoice,
  items,
  profile,
}: {
  invoice: Invoice;
  items: InvoiceItem[];
  profile: BusinessProfile;
}) {
  const template = invoice.template || profile.pdfTemplate || 'modern';
  const status = deriveEffectiveStatus(invoice);
  const balanceDue = roundCurrency(
    status === 'paid' ? 0 : Math.max(0, invoice.total - invoice.amountPaid),
  );

  const isExecutive = template === 'executive';
  const isAura = template === 'aura';
  const isCorporate = template === 'corporate';

  const topAccent =
    template === 'modern' || isCorporate
      ? 'bg-[#2563EB]'
      : template === 'classic'
        ? 'bg-[#0B1B34]'
        : isAura
          ? 'bg-gradient-to-r from-[#2563EB] to-[#60A5FA]'
          : isExecutive
            ? 'bg-[#2563EB]'
            : 'bg-transparent border-b border-slate-200';

  const tableHeaderClass =
    template === 'classic' || isExecutive
      ? 'bg-[#0B1B34] text-white'
      : isCorporate
        ? 'bg-[#2563EB] text-white'
        : isAura
          ? 'bg-[#EFF6FF] text-[#0B1B34] border-b-2 border-[#60A5FA]'
          : template === 'modern'
            ? 'bg-[#F8FAFC] text-[#0B1B34] border-b-2 border-[#2563EB]'
            : 'bg-transparent text-[#0B1B34] border-b border-[#0B1B34]';

  const totalBarClass =
    template === 'classic'
      ? 'bg-[#0B1B34] text-white'
      : template === 'modern' || isExecutive || isAura || isCorporate
        ? 'bg-[#2563EB] text-white'
        : 'bg-[#F8FAFC] text-[#0B1B34] border border-slate-300';

  return (
    <div className="print-only-sheet bg-white text-[#0B1B34] border border-[#E2E8F0] rounded-xl overflow-hidden shadow-sm">
      {/* Header Band */}
      {isExecutive ? (
        <div className="bg-[#0B1B34] text-white px-6 sm:px-8 py-6 border-b-4 border-[#2563EB]">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
            <div className="flex items-start gap-3.5">
              <BrandLogo src={profile.logoDataUrl} size="lg" />
              <div className="space-y-0.5">
                <h2 className="font-display text-xl font-bold text-white">
                  {profile.businessName}
                </h2>
                {profile.address ? (
                  <p className="text-xs text-blue-100/80 max-w-xs whitespace-pre-line">
                    {profile.address}
                  </p>
                ) : null}
                <p className="text-xs text-blue-100/80">
                  {[profile.email, profile.phone].filter(Boolean).join(' · ')}
                </p>
                {profile.taxId ? (
                  <p className="text-xs text-blue-200/80 font-mono">Tax ID: {profile.taxId}</p>
                ) : null}
              </div>
            </div>
            <div className="sm:text-right space-y-1">
              <p className="font-display text-2xl font-bold tracking-tight text-white">
                INVOICE
              </p>
              <p className="font-mono text-sm font-semibold text-[#60A5FA]">
                {invoice.invoiceNumber}
              </p>
              <p className="text-xs text-blue-100/80">
                Status: <span className="font-semibold text-white capitalize">{status}</span>
              </p>
              <p className="text-xs text-blue-100/80 font-mono">Issued: {invoice.issueDate}</p>
              <p className="text-xs text-blue-100/80 font-mono">Due: {invoice.dueDate}</p>
            </div>
          </div>
        </div>
      ) : isAura ? (
        <div className="relative bg-[#EFF6FF] border-b border-[#BFDBFE]">
          <div className={`h-1.5 ${topAccent}`} />
          <div className="px-6 sm:px-8 py-6 flex flex-col sm:flex-row sm:items-start justify-between gap-6">
            <div className="flex items-start gap-3.5">
              <BrandLogo src={profile.logoDataUrl} size="lg" />
              <div className="space-y-0.5">
                <h2 className="font-display text-xl font-bold text-[#0B1B34]">
                  {profile.businessName}
                </h2>
                {profile.address ? (
                  <p className="text-xs text-slate-600 max-w-xs whitespace-pre-line">
                    {profile.address}
                  </p>
                ) : null}
                <p className="text-xs text-slate-600">
                  {[profile.email, profile.phone].filter(Boolean).join(' · ')}
                </p>
                {profile.taxId ? (
                  <p className="text-xs text-slate-500 font-mono">Tax ID: {profile.taxId}</p>
                ) : null}
              </div>
            </div>
            <div className="sm:text-right space-y-1">
              <p className="font-display text-2xl font-bold tracking-tight text-[#2563EB]">
                INVOICE
              </p>
              <p className="font-mono text-sm font-semibold text-[#0B1B34]">
                {invoice.invoiceNumber}
              </p>
              <p className="text-xs text-slate-600">
                Status: <span className="font-semibold text-[#0B1B34] capitalize">{status}</span>
              </p>
              <p className="text-xs text-slate-600 font-mono">Issued: {invoice.issueDate}</p>
              <p className="text-xs text-slate-600 font-mono">Due: {invoice.dueDate}</p>
            </div>
          </div>
        </div>
      ) : (
        <div className={`h-2 ${topAccent}`} />
      )}

      <div className="p-6 sm:p-8 space-y-6">
        {/* Header for non-banner templates */}
        {!isExecutive && !isAura ? (
          <div
            className={`flex flex-col sm:flex-row sm:items-start justify-between gap-6 ${
              isCorporate ? 'p-4 border border-[#0B1B34]/20 rounded-md' : ''
            }`}
          >
            <div className="flex items-start gap-3.5">
              <BrandLogo src={profile.logoDataUrl} size="lg" />
              <div className="space-y-0.5">
                <h2 className="font-display text-xl font-bold text-[#0B1B34]">
                  {profile.businessName}
                </h2>
                {profile.address ? (
                  <p className="text-xs text-slate-600 max-w-xs whitespace-pre-line">
                    {profile.address}
                  </p>
                ) : null}
                <p className="text-xs text-slate-600">
                  {[profile.email, profile.phone].filter(Boolean).join(' · ')}
                </p>
                {profile.website ? (
                  <p className="text-xs text-[#2563EB]">{profile.website}</p>
                ) : null}
                {profile.taxId ? (
                  <p className="text-xs text-slate-500 font-mono">Tax ID: {profile.taxId}</p>
                ) : null}
              </div>
            </div>

            <div className="sm:text-right space-y-1">
              <p
                className={`font-display text-2xl font-bold tracking-tight ${
                  template === 'modern' || isCorporate ? 'text-[#2563EB]' : 'text-[#0B1B34]'
                }`}
              >
                INVOICE
              </p>
              <p className="font-mono text-sm font-semibold text-[#0B1B34]">
                {invoice.invoiceNumber}
              </p>
              <p className="text-xs text-slate-500">
                Status:{' '}
                <span className="font-semibold text-[#0B1B34] capitalize">{status}</span>
              </p>
              <p className="text-xs text-slate-500 font-mono">Issued: {invoice.issueDate}</p>
              <p className="text-xs text-slate-500 font-mono">Due: {invoice.dueDate}</p>
            </div>
          </div>
        ) : null}

        {/* Bill to + Balance strip */}
        <div
          className={`flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
            template === 'modern' || isExecutive || isAura
              ? 'p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]'
              : isCorporate
                ? 'grid sm:grid-cols-5 border border-[#E2E8F0] rounded-md overflow-hidden p-0 gap-0'
                : 'border-y border-[#E2E8F0] py-4'
          }`}
        >
          <div className={`space-y-0.5 ${isCorporate ? 'sm:col-span-3 p-4' : ''}`}>
            <p className="text-xs font-semibold text-slate-500">Bill to</p>
            <p className="font-display text-base font-bold text-[#0B1B34]">
              {invoice.customerName}
            </p>
            {invoice.customerCompany ? (
              <p className="text-xs text-slate-600">{invoice.customerCompany}</p>
            ) : null}
            {invoice.customerAddress ? (
              <p className="text-xs text-slate-600 max-w-xs">{invoice.customerAddress}</p>
            ) : null}
            <p className="text-xs text-slate-600">
              {[invoice.customerEmail, invoice.customerPhone].filter(Boolean).join(' · ')}
            </p>
            {invoice.customerTaxId ? (
              <p className="text-xs text-slate-500 font-mono">
                Tax ID: {invoice.customerTaxId}
              </p>
            ) : null}
          </div>
          <div
            className={`sm:text-right ${
              isCorporate ? 'sm:col-span-2 p-4 bg-[#F8FAFC] border-t sm:border-t-0 sm:border-l border-[#E2E8F0]' : ''
            }`}
          >
            <p className="text-xs font-semibold text-slate-500">Amount due</p>
            <p
              className={`font-mono text-2xl font-bold tabular-nums mt-0.5 ${
                template === 'modern' || isExecutive || isAura || isCorporate
                  ? 'text-[#2563EB]'
                  : 'text-[#0B1B34]'
              }`}
            >
              {formatMoney(balanceDue, invoice.currency)}
            </p>
            <p className="text-xs text-slate-500 mt-1 tabular-nums font-mono">
              Total billed: {formatMoney(invoice.total, invoice.currency)}
            </p>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className={tableHeaderClass}>
                <th className="text-left text-xs font-semibold py-2.5 px-3">Description</th>
                <th className="text-right text-xs font-semibold py-2.5 px-3">Qty</th>
                <th className="text-right text-xs font-semibold py-2.5 px-3">Unit price</th>
                <th className="text-right text-xs font-semibold py-2.5 px-3">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {items.map((item, idx) => (
                <tr key={item.id} className={isCorporate && idx % 2 === 1 ? 'bg-[#F8FAFC]' : ''}>
                  <td className="py-3 px-3 align-top">
                    <p className="font-semibold text-[#0B1B34]">{item.name}</p>
                    {item.description ? (
                      <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>
                    ) : null}
                  </td>
                  <td className="py-3 px-3 text-right align-top font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {item.quantity}
                    {item.unit ? ` ${item.unit}` : ''}
                  </td>
                  <td className="py-3 px-3 text-right align-top font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {formatMoney(item.unitPrice, invoice.currency)}
                  </td>
                  <td className="py-3 px-3 text-right align-top font-mono tabular-nums font-semibold text-[#0B1B34] whitespace-nowrap">
                    {formatMoney(item.lineTotal, invoice.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="flex justify-end">
          <div className="w-full sm:w-72 space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">
                {formatMoney(invoice.subtotal, invoice.currency)}
              </span>
            </div>
            {invoice.discountAmount > 0 ? (
              <div className="flex justify-between text-slate-600">
                <span>
                  Discount
                  {invoice.discountType === 'percent' ? ` (${invoice.discountValue}%)` : ''}
                </span>
                <span className="font-mono tabular-nums text-emerald-700">
                  -{formatMoney(invoice.discountAmount, invoice.currency)}
                </span>
              </div>
            ) : null}
            <div className="flex justify-between text-slate-600">
              <span>
                {invoice.taxLabel || 'Tax'} ({invoice.taxRate}%)
              </span>
              <span className="font-mono tabular-nums">
                {formatMoney(invoice.taxAmount, invoice.currency)}
              </span>
            </div>
            <div className={`flex justify-between items-center px-3 py-2.5 rounded-lg font-semibold ${totalBarClass}`}>
              <span>Total</span>
              <span className="font-mono tabular-nums text-base">
                {formatMoney(invoice.total, invoice.currency)}
              </span>
            </div>
            {invoice.amountPaid > 0 ? (
              <>
                <div className="flex justify-between text-slate-600 pt-1">
                  <span>Amount paid</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(invoice.amountPaid, invoice.currency)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-[#0B1B34]">
                  <span>Balance due</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(balanceDue, invoice.currency)}
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </div>

        {/* Authorized Signature (Executive Suite) */}
        {isExecutive ? (
          <div className="pt-4">
            <div className="w-52 border-t border-[#0B1B34] pt-1.5">
              <p className="text-xs text-slate-500">
                Authorized signature{profile.ownerName ? ` — ${profile.ownerName}` : ''}
              </p>
            </div>
          </div>
        ) : null}

        {/* Notes & Terms */}
        {invoice.notes || invoice.paymentTerms ? (
          <div className="grid sm:grid-cols-2 gap-6 pt-5 border-t border-[#E2E8F0] text-xs">
            {invoice.notes ? (
              <div className="space-y-1">
                <p className="font-semibold text-slate-500">Notes</p>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                  {invoice.notes}
                </p>
              </div>
            ) : null}
            {invoice.paymentTerms ? (
              <div className="space-y-1">
                <p className="font-semibold text-slate-500">Payment terms</p>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                  {invoice.paymentTerms}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
