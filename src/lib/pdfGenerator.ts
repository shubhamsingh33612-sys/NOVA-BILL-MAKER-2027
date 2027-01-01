import { jsPDF } from 'jspdf';
import {
  CURRENCY_MAP,
  type BusinessProfile,
  type CurrencyCode,
  type Invoice,
  type InvoiceItem,
} from '../types/models';
import { deriveEffectiveStatus, roundCurrency } from './invoiceMath';

const BLUE = [37, 99, 235] as const;       // Electric Blue #2563EB
const LIGHT_BLUE = [96, 165, 250] as const; // Light Blue #60A5FA (Aura Fusion)
const SOFT_BLUE_BG = [239, 246, 255] as const; // #EFF6FF
const NAVY = [11, 27, 52] as const;         // #0B1B34
const SLATE = [71, 85, 105] as const;
const MUTED = [100, 116, 139] as const;
const LIGHT_BG = [248, 250, 252] as const;
const BORDER = [226, 232, 240] as const;

/**
 * Standard PDF Helvetica uses WinAnsi encoding which lacks glyphs such as INR '₹' (U+20B9).
 * Use ASCII currency prefixes when needed so generated PDFs never display garbled symbols.
 */
export function formatPdfMoney(amount: number, currency: CurrencyCode = 'USD'): string {
  const meta = CURRENCY_MAP[currency] ?? CURRENCY_MAP.USD;
  const safe = Number.isFinite(amount) ? amount : 0;
  const formattedNumber = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits: meta.code === 'JPY' ? 0 : 2,
    maximumFractionDigits: meta.code === 'JPY' ? 0 : 2,
  }).format(safe);

  if (currency === 'INR') return `INR ${formattedNumber}`;
  if (currency === 'AED') return `AED ${formattedNumber}`;
  return `${meta.symbol}${formattedNumber}`;
}

export function buildInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  profile: BusinessProfile,
): jsPDF {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  const template = invoice.template || profile.pdfTemplate || 'modern';
  const effectiveStatus = deriveEffectiveStatus(invoice).toUpperCase();
  const balanceDue = roundCurrency(
    effectiveStatus === 'PAID' ? 0 : Math.max(0, invoice.total - invoice.amountPaid),
  );

  const isExecutive = template === 'executive';
  const isAura = template === 'aura';
  const isCorporate = template === 'corporate';

  let y = 42;

  // Header styling per template (3 Free + 3 Premium — strictly Aura Fusion, no cyan)
  if (isExecutive) {
    pdf.setFillColor(...NAVY);
    pdf.rect(0, 0, pageWidth, 128, 'F');
    pdf.setFillColor(...BLUE);
    pdf.rect(0, 128, pageWidth, 5, 'F');
    y = 34;
  } else if (isAura) {
    pdf.setFillColor(...SOFT_BLUE_BG);
    pdf.rect(0, 0, pageWidth, 134, 'F');
    pdf.setFillColor(...LIGHT_BLUE);
    pdf.rect(0, 0, 10, 134, 'F');
    pdf.setFillColor(...BLUE);
    pdf.rect(0, 0, pageWidth, 6, 'F');
    y = 36;
  } else if (isCorporate) {
    pdf.setFillColor(...BLUE);
    pdf.rect(0, 0, pageWidth, 10, 'F');
    pdf.setDrawColor(...NAVY);
    pdf.setLineWidth(1.5);
    pdf.rect(margin - 12, 26, contentWidth + 24, 108);
    y = 44;
  } else if (template === 'modern') {
    pdf.setFillColor(...BLUE);
    pdf.rect(0, 0, pageWidth, 8, 'F');
    y = 48;
  } else if (template === 'classic') {
    pdf.setFillColor(...NAVY);
    pdf.rect(0, 0, pageWidth, 12, 'F');
    y = 52;
  } else {
    y = 46;
  }

  // Logo + Business Identity (left)
  let textStartX = margin;
  if (profile.logoDataUrl && profile.logoDataUrl.startsWith('data:image/')) {
    try {
      const format = profile.logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      pdf.addImage(profile.logoDataUrl, format, margin, y - 4, 40, 40);
      textStartX = margin + 52;
    } catch {
      textStartX = margin;
    }
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(isExecutive ? 18 : 17);
  if (isExecutive) {
    pdf.setTextColor(255, 255, 255);
  } else {
    pdf.setTextColor(...NAVY);
  }
  pdf.text(profile.businessName || 'NOVA BILL MAKER', textStartX, y + 12);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  if (isExecutive) {
    pdf.setTextColor(219, 234, 254);
  } else {
    pdf.setTextColor(...SLATE);
  }
  let infoY = y + 26;
  const businessLines = [
    profile.address,
    [profile.email, profile.phone].filter(Boolean).join('  •  '),
    profile.website,
    profile.taxId ? `Tax ID: ${profile.taxId}` : '',
  ].filter(Boolean) as string[];

  for (const line of businessLines) {
    const wrapped = pdf.splitTextToSize(line, 250);
    pdf.text(wrapped, textStartX, infoY);
    infoY += wrapped.length * 12;
  }

  // Invoice Title & Meta (right)
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(template === 'minimal' ? 20 : 24);
  const headingColor =
    isExecutive
      ? ([255, 255, 255] as const)
      : template === 'modern' || isAura || isCorporate
        ? BLUE
        : NAVY;
  pdf.setTextColor(headingColor[0], headingColor[1], headingColor[2]);
  pdf.text('INVOICE', pageWidth - margin, y + 14, { align: 'right' });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  if (isExecutive) {
    pdf.setTextColor(147, 197, 253);
  } else {
    pdf.setTextColor(...NAVY);
  }
  pdf.text(invoice.invoiceNumber, pageWidth - margin, y + 32, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  if (isExecutive) {
    pdf.setTextColor(226, 232, 240);
  } else {
    pdf.setTextColor(...MUTED);
  }
  pdf.text(`Status: ${effectiveStatus}`, pageWidth - margin, y + 46, { align: 'right' });
  pdf.text(`Issued: ${invoice.issueDate}`, pageWidth - margin, y + 59, { align: 'right' });
  pdf.text(`Due: ${invoice.dueDate}`, pageWidth - margin, y + 72, { align: 'right' });

  if (isExecutive) {
    y = 156;
  } else if (isAura) {
    y = 158;
  } else if (isCorporate) {
    y = 154;
  } else {
    y = Math.max(infoY, y + 88) + 18;
    pdf.setDrawColor(...BORDER);
    pdf.setLineWidth(1);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 20;
  }

  // Bill To & Summary strip
  const hasSoftCard = template === 'modern' || isExecutive || isAura;
  if (hasSoftCard) {
    const bg = isAura ? LIGHT_BG : SOFT_BLUE_BG;
    pdf.setFillColor(bg[0], bg[1], bg[2]);
    pdf.roundedRect(margin, y - 10, contentWidth, 84, 6, 6, 'F');
    if (isAura || isExecutive) {
      pdf.setDrawColor(...BORDER);
      pdf.setLineWidth(0.75);
      pdf.roundedRect(margin, y - 10, contentWidth, 84, 6, 6, 'S');
    }
  } else if (isCorporate) {
    pdf.setDrawColor(...BORDER);
    pdf.setLineWidth(1);
    pdf.rect(margin, y - 10, contentWidth, 84);
    pdf.line(margin + contentWidth * 0.6, y - 10, margin + contentWidth * 0.6, y + 74);
  }

  const cardInset = hasSoftCard || isCorporate ? 14 : 0;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...MUTED);
  pdf.text('BILL TO', margin + cardInset, y + 4);

  let custY = y + 18;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  pdf.setTextColor(...NAVY);
  pdf.text(invoice.customerName, margin + cardInset, custY);
  custY += 14;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(...SLATE);
  const custLines = [
    invoice.customerCompany,
    invoice.customerAddress,
    [invoice.customerEmail, invoice.customerPhone].filter(Boolean).join('  •  '),
    invoice.customerTaxId ? `Tax ID: ${invoice.customerTaxId}` : '',
  ].filter(Boolean) as string[];

  let custLinesRendered = 0;
  for (const line of custLines) {
    const wrapped = pdf.splitTextToSize(line, 250);
    pdf.text(wrapped, margin + cardInset, custY);
    custY += wrapped.length * 12;
    custLinesRendered += wrapped.length;
  }

  const summaryRight = pageWidth - margin - cardInset;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...MUTED);
  pdf.text('AMOUNT DUE', summaryRight, y + 4, { align: 'right' });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(20);
  const dueColor = isExecutive || isAura || isCorporate || template === 'modern' ? BLUE : NAVY;
  pdf.setTextColor(dueColor[0], dueColor[1], dueColor[2]);
  pdf.text(formatPdfMoney(balanceDue, invoice.currency), summaryRight, y + 28, { align: 'right' });

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(...SLATE);
  pdf.text(`Currency: ${invoice.currency}`, summaryRight, y + 44, { align: 'right' });
  pdf.text(`Total Billed: ${formatPdfMoney(invoice.total, invoice.currency)}`, summaryRight, y + 57, { align: 'right' });

  const extraCustHeight = Math.max(0, (custLinesRendered - 3) * 12);
  y += (hasSoftCard || isCorporate ? 96 : 86) + extraCustHeight;

  // Table header
  const colDescX = margin + 10;
  const colQtyX = margin + contentWidth * 0.56;
  const colPriceX = margin + contentWidth * 0.76;
  const colTotalX = pageWidth - margin - 10;

  if (template === 'classic' || isExecutive) {
    pdf.setFillColor(...NAVY);
    pdf.rect(margin, y, contentWidth, 26, 'F');
    pdf.setTextColor(255, 255, 255);
  } else if (isCorporate) {
    pdf.setFillColor(...BLUE);
    pdf.rect(margin, y, contentWidth, 26, 'F');
    pdf.setTextColor(255, 255, 255);
  } else if (isAura) {
    pdf.setFillColor(...SOFT_BLUE_BG);
    pdf.rect(margin, y, contentWidth, 26, 'F');
    pdf.setDrawColor(...LIGHT_BLUE);
    pdf.setLineWidth(1.5);
    pdf.line(margin, y + 26, pageWidth - margin, y + 26);
    pdf.setTextColor(...NAVY);
  } else if (template === 'modern') {
    pdf.setFillColor(...LIGHT_BG);
    pdf.rect(margin, y, contentWidth, 26, 'F');
    pdf.setDrawColor(...BLUE);
    pdf.setLineWidth(1.5);
    pdf.line(margin, y + 26, pageWidth - margin, y + 26);
    pdf.setTextColor(...NAVY);
  } else {
    pdf.setDrawColor(...NAVY);
    pdf.setLineWidth(1);
    pdf.line(margin, y + 24, pageWidth - margin, y + 24);
    pdf.setTextColor(...NAVY);
  }

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text('DESCRIPTION', colDescX, y + 16);
  pdf.text('QTY', colQtyX, y + 16, { align: 'right' });
  pdf.text('UNIT PRICE', colPriceX, y + 16, { align: 'right' });
  pdf.text('LINE TOTAL', colTotalX, y + 16, { align: 'right' });
  y += 38;

  // Items rows
  items.forEach((item, index) => {
    if (y > pageHeight - 155) {
      pdf.addPage();
      y = 48;
    }

    if (isCorporate && index % 2 === 1) {
      pdf.setFillColor(...LIGHT_BG);
      pdf.rect(margin, y - 12, contentWidth, item.description ? 34 : 24, 'F');
    }

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(...NAVY);
    pdf.text(item.name, colDescX, y);

    let rowBottom = y + 14;
    if (item.description) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(...MUTED);
      const descLines = pdf.splitTextToSize(item.description, contentWidth * 0.46);
      pdf.text(descLines, colDescX, y + 13);
      rowBottom = y + 13 + descLines.length * 11;
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(...SLATE);
    pdf.text(`${item.quantity}${item.unit ? ` ${item.unit}` : ''}`, colQtyX, y, { align: 'right' });
    pdf.text(formatPdfMoney(item.unitPrice, invoice.currency), colPriceX, y, { align: 'right' });

    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(...NAVY);
    pdf.text(formatPdfMoney(item.lineTotal, invoice.currency), colTotalX, y, { align: 'right' });

    pdf.setDrawColor(...BORDER);
    pdf.setLineWidth(isCorporate ? 0.75 : 0.5);
    pdf.line(margin, rowBottom + 4, pageWidth - margin, rowBottom + 4);
    y = rowBottom + 18;
  });

  y += 8;

  // Totals block (right aligned)
  const labelX = margin + contentWidth * 0.56;
  const valueX = pageWidth - margin - 10;

  const drawTotalRow = (label: string, val: string, bold = false, highlight = false) => {
    if (highlight) {
      const totalBg = template === 'classic' ? NAVY : BLUE;
      pdf.setFillColor(totalBg[0], totalBg[1], totalBg[2]);
      pdf.roundedRect(labelX - 12, y - 14, pageWidth - margin - labelX + 12, 28, 4, 4, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.text(label, labelX, y + 4);
      pdf.text(val, valueX, y + 4, { align: 'right' });
      y += 32;
      return;
    }
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(bold ? 10 : 9.5);
    const rowTextColor = bold ? NAVY : SLATE;
    pdf.setTextColor(rowTextColor[0], rowTextColor[1], rowTextColor[2]);
    pdf.text(label, labelX, y);
    pdf.text(val, valueX, y, { align: 'right' });
    y += 18;
  };

  drawTotalRow('Subtotal', formatPdfMoney(invoice.subtotal, invoice.currency));
  if (invoice.discountAmount > 0) {
    const discLabel =
      invoice.discountType === 'percent'
        ? `Discount (${invoice.discountValue}%)`
        : 'Discount';
    drawTotalRow(discLabel, `-${formatPdfMoney(invoice.discountAmount, invoice.currency)}`);
  }
  drawTotalRow(
    `${invoice.taxLabel || 'Tax'} (${invoice.taxRate}%)`,
    formatPdfMoney(invoice.taxAmount, invoice.currency),
  );
  y += 4;
  drawTotalRow('Total', formatPdfMoney(invoice.total, invoice.currency), true, true);

  if (invoice.amountPaid > 0) {
    drawTotalRow('Amount Paid', formatPdfMoney(invoice.amountPaid, invoice.currency));
    drawTotalRow('Balance Due', formatPdfMoney(balanceDue, invoice.currency), true);
  }

  // Authorized signature line for Executive Suite
  if (isExecutive) {
    if (y > pageHeight - 170) {
      pdf.addPage();
      y = 48;
    }
    const sigY = Math.min(pageHeight - 150, y + 26);
    pdf.setDrawColor(...NAVY);
    pdf.setLineWidth(0.75);
    pdf.line(margin, sigY, margin + 170, sigY);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(...MUTED);
    pdf.text(
      `Authorized signature${profile.ownerName ? ` — ${profile.ownerName}` : ''}`,
      margin,
      sigY + 12,
    );
    y = sigY + 18;
  }

  // Notes & Payment Terms with page break guard
  if (invoice.notes || invoice.paymentTerms) {
    if (y > pageHeight - 130) {
      pdf.addPage();
      y = 48;
    } else {
      y = Math.max(y + 18, pageHeight - 125);
    }
    pdf.setDrawColor(...BORDER);
    pdf.setLineWidth(0.75);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 16;

    const halfWidth = contentWidth / 2 - 12;
    if (invoice.notes) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(...MUTED);
      pdf.text('NOTES', margin, y);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(...SLATE);
      pdf.text(pdf.splitTextToSize(invoice.notes, halfWidth), margin, y + 13);
    }

    if (invoice.paymentTerms) {
      const termsX = margin + contentWidth / 2 + 12;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.5);
      pdf.setTextColor(...MUTED);
      pdf.text('PAYMENT TERMS', termsX, y);
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.5);
      pdf.setTextColor(...SLATE);
      pdf.text(pdf.splitTextToSize(invoice.paymentTerms, halfWidth), termsX, y + 13);
    }
  }

  // Clean quiet footer
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(...MUTED);
  pdf.text(
    `Generated with NOVA BILL MAKER  •  ${profile.businessName || ''}`.trim(),
    pageWidth / 2,
    pageHeight - 24,
    { align: 'center' },
  );

  return pdf;
}

export function downloadInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  profile: BusinessProfile,
): void {
  const pdf = buildInvoicePdf(invoice, items, profile);
  pdf.save(`${invoice.invoiceNumber}.pdf`);
}

export async function shareInvoicePdf(
  invoice: Invoice,
  items: InvoiceItem[],
  profile: BusinessProfile,
): Promise<'shared' | 'downloaded'> {
  const pdf = buildInvoicePdf(invoice, items, profile);
  const blob = pdf.output('blob');
  const file = new File([blob], `${invoice.invoiceNumber}.pdf`, {
    type: 'application/pdf',
  });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Invoice ${invoice.invoiceNumber}`,
          text: `Invoice ${invoice.invoiceNumber} from ${profile.businessName} for ${formatPdfMoney(invoice.total, invoice.currency)}.`,
          files: [file],
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  pdf.save(`${invoice.invoiceNumber}.pdf`);
  return 'downloaded';
}
