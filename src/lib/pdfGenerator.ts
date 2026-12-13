// Pure TypeScript Dependency-Free PDF Generator for ERP

import { INVOICE_PAPER, invoiceClock, type InvoicePaperSize } from './invoicePaper';
import { getInvoiceCharges } from './invoiceCharges';
import { getSalesPriceUnitSuffix, getSalesQuantityDisplay, getSalesQuantityOptions, getSalesUnitPriceDisplay } from './salesQuantity';

const POINTS_PER_MM = 72 / 25.4;

export class PdfDocument {
  private pages: string[][] = [];
  private contentStream: string[] = [];
  public width: number;
  public height: number;

  constructor(paperSize: InvoicePaperSize = 'A5') {
    const { width, height } = INVOICE_PAPER[paperSize];
    this.width = Number((width * POINTS_PER_MM).toFixed(3));
    this.height = Number((height * POINTS_PER_MM).toFixed(3));
  }

  // Draw rectangle
  rect(x: number, y: number, w: number, h: number, fill = false, stroke = true, fillColor?: [number, number, number]) {
    const pdfY = this.height - y - h;
    let op = '';
    if (fillColor) {
      op += `${fillColor[0]} ${fillColor[1]} ${fillColor[2]} rg `;
    }
    op += `${x.toFixed(2)} ${pdfY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`;
    if (fill && stroke) op += ' B';
    else if (fill) op += ' f';
    else if (stroke) op += ' S';
    if (fillColor) op += ' 0 0 0 rg';
    this.contentStream.push(op);
  }

  // Draw line
  line(x1: number, y1: number, x2: number, y2: number, lineWidth = 0.8, color?: [number, number, number]) {
    const py1 = this.height - y1;
    const py2 = this.height - y2;
    let col = color ? `${color[0]} ${color[1]} ${color[2]} RG ` : '';
    this.contentStream.push(`${col}${lineWidth} w ${x1.toFixed(2)} ${py1.toFixed(2)} m ${x2.toFixed(2)} ${py2.toFixed(2)} l S 1 w 0 0 0 RG`);
  }

  // Draw text
  text(
    str: string,
    x: number,
    y: number,
    size = 9,
    bold = false,
    align: 'left' | 'center' | 'right' = 'left',
    color?: [number, number, number]
  ) {
    if (!str) return;
    // Strip characters unsupported in standard PDF WinAnsiEncoding / Type1 Helvetica
    const cleanStr = str
      .replace(/₹/g, 'Rs. ')
      .replace(/[^\x00-\x7F]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

    const font = bold ? '/F2' : '/F1';
    const pdfY = this.height - y;

    // Approximate width for alignment
    let posX = x;
    const approxWidth = cleanStr.length * size * (bold ? 0.54 : 0.5);
    if (align === 'center') posX = x - approxWidth / 2;
    else if (align === 'right') posX = x - approxWidth;

    let colOp = color ? `${color[0]} ${color[1]} ${color[2]} rg ` : '';
    this.contentStream.push(`BT ${colOp}${font} ${size} Tf ${posX.toFixed(2)} ${pdfY.toFixed(2)} Td (${cleanStr}) Tj ET ${color ? '0 0 0 rg' : ''}`);
  }

  addPage() {
    this.pages.push(this.contentStream);
    this.contentStream = [];
  }

  build(): Uint8Array {
    const pages = [...this.pages, this.contentStream];
    const pageRefs = pages.map((_, index) => `${5 + index * 2} 0 R`).join(' ');
    const objs: string[] = [
      '',
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${pageRefs}] /Count ${pages.length} >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    ];
    pages.forEach((page, index) => {
      const stream = page.join('\n');
      objs.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Contents ${6 + index * 2} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      );
    });

    let output = '%PDF-1.4\n';
    const xrefOffsets: number[] = [0];

    for (let i = 1; i < objs.length; i++) {
      // PDF commands and the sanitized text in each stream use only ASCII.
      xrefOffsets[i] = output.length;
      output += `${i} 0 obj\n${objs[i]}\nendobj\n`;
    }

    const startXref = output.length;
    output += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) {
      const offStr = String(xrefOffsets[i]).padStart(10, '0');
      output += `${offStr} 00000 n \n`;
    }

    output += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${startXref}\n%%EOF\n`;

    return new TextEncoder().encode(output);
  }
}

import { getPrintedItemName } from './hsn';
import type { LedgerStatement } from './ledgerStatement';

export function numberToWords(num: number): string {
  if (!num || isNaN(num) || num <= 0) return 'Rupees Zero Only';
  const a = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertLessThanOneThousand = (n: number): string => {
    if (n === 0) return '';
    if (n < 20) return a[n];
    const digit = n % 10;
    return b[Math.floor(n / 10)] + (digit ? ' ' + a[digit] : '');
  };

  const integerPart = Math.floor(Math.abs(num));
  const paisePart = Math.round((Math.abs(num) - integerPart) * 100);

  let str = '';
  const crore = Math.floor(integerPart / 10000000);
  let rem = integerPart % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  const thousand = Math.floor(rem / 1000);
  rem = rem % 1000;
  const hundred = Math.floor(rem / 100);
  rem = rem % 100;

  if (crore > 0) {
    str += (crore < 100 ? convertLessThanOneThousand(crore) : numberToWords(crore).replace(' Rupees Only', '')) + ' Crore ';
  }
  if (lakh > 0) {
    str += convertLessThanOneThousand(lakh) + ' Lakh ';
  }
  if (thousand > 0) {
    str += convertLessThanOneThousand(thousand) + ' Thousand ';
  }
  if (hundred > 0) {
    str += a[hundred] + ' Hundred ';
  }
  if (rem > 0) {
    str += convertLessThanOneThousand(rem) + ' ';
  }

  str = str.trim() || 'Zero';
  str = 'Rupees ' + str;

  if (paisePart > 0) {
    str += ' and ' + convertLessThanOneThousand(paisePart) + ' Paise';
  }

  return str + ' Only';
}

// Generate Tax Invoice PDF matching the exact Preview Bill layout & structure
export function generateSaleInvoicePdf(
  sale: any,
  paperSize: InvoicePaperSize = 'A5',
  includeBank = false
): Uint8Array {
  const doc = new PdfDocument(paperSize);
  const pad = INVOICE_PAPER[paperSize].margin * POINTS_PER_MM;
  const contentW = doc.width - pad * 2;
  const scale = contentW / ((INVOICE_PAPER.A5.width - 2 * INVOICE_PAPER.A5.margin) * POINTS_PER_MM);

  // Outer Border (1.5px like preview bill)
  doc.rect(pad, pad, contentW, doc.height - pad * 2, false, true);

  // 1. Centered Header: TAX INVOICE
  const headerBarH = 20 * scale;
  doc.rect(pad, pad, contentW, headerBarH, true, true, [0.96, 0.96, 0.96]);
  doc.text('TAX INVOICE', doc.width / 2, pad + 14 * scale, 11 * scale, true, 'center');
  doc.line(pad, pad + headerBarH, pad + contentW, pad + headerBarH, 1.2);

  // 2. Fixed Header Section (Company Info Left & Invoice Meta Right)
  const metaSplitX = pad + contentW * 0.58;
  const topInfoY = pad + headerBarH;
  const companyH = 68 * scale;

  // Left: Company Details
  let cy = topInfoY + 12 * scale;
  doc.text('Shri Sharda Traders', pad + 8, cy, 12 * scale, true);
  cy += 11 * scale;
  doc.text('Wholesale & Retail: Commercial Plywood, Marine Ply, Veneers,', pad + 8, cy, 6.2 * scale);
  cy += 8 * scale;
  doc.text('Laminates, Flush Doors, Timber & Adhesives', pad + 8, cy, 6.2 * scale);
  cy += 9 * scale;
  doc.text('Near Sharda Vijay Saw Mill, Opposite Agrawal Bhavan, Nandurbar 425412', pad + 8, cy, 6.5 * scale);
  cy += 9 * scale;
  doc.text('State: Maharashtra (Code: 27) | Dist. Nandurbar - 425412', pad + 8, cy, 6.8 * scale, true);
  cy += 9 * scale;
  doc.text('Phone: 9372722722 / 9270702121', pad + 8, cy, 6.8 * scale);

  // Vertical Divider
  doc.line(metaSplitX, topInfoY, metaSplitX, topInfoY + companyH, 1);

  // Right: Invoice Meta
  let my = topInfoY + 12 * scale;
  doc.text('Invoice No:', metaSplitX + 8, my, 7.5 * scale, true);
  doc.text(String(sale.invoiceNumber || ''), pad + contentW - 8, my, 8.5 * scale, true, 'right');
  my += 11 * scale;
  doc.text('Invoice Date:', metaSplitX + 8, my, 7.5 * scale);
  doc.text(String(sale.invoiceDate || ''), pad + contentW - 8, my, 7.5 * scale, false, 'right');
  my += 11 * scale;
  doc.text('Time (IST):', metaSplitX + 8, my, 7.5 * scale);
  doc.text(invoiceClock(String(sale.invoiceTime || 'IST')), pad + contentW - 8, my, 7.5 * scale, false, 'right');

  const afterCompanyY = topInfoY + companyH;
  doc.line(pad, afterCompanyY, pad + contentW, afterCompanyY, 1);

  // 3. Details of Receiver (Billed To)
  let py = afterCompanyY + 10 * scale;
  doc.text('DETAILS OF RECEIVER (BILLED TO):', pad + 8, py, 6.5 * scale, true, 'left', [0.35, 0.35, 0.35]);
  py += 11 * scale;
  doc.text(String(sale.partyName || 'Counter Sales').toUpperCase(), pad + 8, py, 9.5 * scale, true);

  let parsedPhone = '';
  let parsedAddress = '';
  let parsedItems: any[] = [];
  let charges: ReturnType<typeof getInvoiceCharges> = [];
  let parsedPaymentMode = sale.paymentMode || (sale.paymentStatus === 'Unpaid' ? 'Credit' : 'Cash');
  let parsedUpiId = sale.upiId || '';
  let parsedTxnId = sale.transactionId || '';

  try {
    if (sale.itemsJson) {
      const p = typeof sale.itemsJson === 'string' ? JSON.parse(sale.itemsJson) : sale.itemsJson;
      if (p.partyPhone) parsedPhone = p.partyPhone;
      if (p.billingAddress) parsedAddress = p.billingAddress;
      if (Array.isArray(p.items)) parsedItems = p.items;
      charges = getInvoiceCharges(p.additionalCharges);
      if (p.paymentMode) parsedPaymentMode = p.paymentMode;
      if (p.upiId) parsedUpiId = p.upiId;
      if (p.transactionId) parsedTxnId = p.transactionId;
    }
  } catch {}

  py += 9 * scale;
  doc.text(parsedAddress ? parsedAddress.slice(0, 65) : 'Local Counter Delivery / Nandurbar, Maharashtra', pad + 8, py, 7 * scale);
  py += 9 * scale;
  doc.text(`State: 27-Maharashtra (Code: 27)${parsedPhone ? ` | Phone: ${parsedPhone}` : ''}`, pad + 8, py, 6.8 * scale);

  const afterPartyY = py + 6 * scale;
  doc.line(pad, afterPartyY, pad + contentW, afterPartyY, 1);

  // 4. Rectangular Items Table
  // Columns matching Preview Bill:
  // Sr. | Item Description | Quantity | Rate/Sec. UOM | Unit Rate (Rs) | Total (Rs)
  const colX0 = pad;
  const colX1 = pad + 18 * scale;
  const colX2 = pad + contentW * 0.46;
  const colX3 = pad + contentW * 0.59;
  const colX4 = pad + contentW * 0.73;
  const colX5 = pad + contentW * 0.86;
  const colX6 = pad + contentW;

  const thH = 16 * scale;
  let thY = afterPartyY;
  const drawTableHeader = () => {
    doc.rect(colX0, thY, contentW, thH, true, true, [0.94, 0.94, 0.94]);
    doc.text('Sr.', (colX0 + colX1) / 2, thY + 11 * scale, 7 * scale, true, 'center');
    doc.text('Item Description', colX1 + 4, thY + 11 * scale, 7 * scale, true);
    doc.text('Quantity', colX3 - 4, thY + 11 * scale, 7 * scale, true, 'right');
    doc.text('Rate / UOM', colX4 - 4, thY + 11 * scale, 7 * scale, true, 'right');
    doc.text('Unit Rate', colX5 - 4, thY + 11 * scale, 7 * scale, true, 'right');
    doc.text('Total (Rs)', colX6 - 4, thY + 11 * scale, 7 * scale, true, 'right');
  };
  const drawTableDividers = (bottomY: number) => {
    for (const x of [colX1, colX2, colX3, colX4, colX5]) {
      doc.line(x, thY, x, bottomY, 0.8);
    }
  };
  drawTableHeader();

  // Parse or Fallback items
  if (parsedItems.length === 0) {
    const fallbackAmount = (sale.taxableValue || sale.invoiceAmount || 0) - charges.reduce((sum, charge) => sum + charge.amount, 0);
    parsedItems = [{
      itemName: 'Commercial Plywood / Goods',
      quantity: 1,
      uom: 'PCS',
      unitPrice: fallbackAmount,
      total: fallbackAmount,
    }];
  }

  // Calculate bottom reserve height so we can pad the table to lock at bottom
  const bankSignH = (includeBank ? 52 : 38) * scale;
  const wordsH = 16 * scale;
  const settlementH = 36 * scale;
  const totalTaxable = Number(sale.taxableValue || sale.invoiceAmount || 0);
  const totalGst = Number((sale.cgst || 0) + (sale.sgst || 0) + (sale.igst || 0));
  const hasRoundOff = Math.abs(Number(sale.roundOff || 0)) > 0.001;
  const totalsH = (14 + (totalGst > 0 ? 13 : 0) + (hasRoundOff ? 12 : 0) + 16) * scale;
  const bottomReservedH = totalsH + settlementH + wordsH + bankSignH;
  const tableBottomY = doc.height - pad - bottomReservedH;

  let rowY = thY + thH;
  const rowHeight = 17 * scale;

  const startRow = () => {
    if (rowY + rowHeight > tableBottomY) {
      drawTableDividers(rowY);
      doc.addPage();
      doc.rect(pad, pad, contentW, doc.height - pad * 2);
      doc.text(`TAX INVOICE #${sale.invoiceNumber || ''} (continued)`, doc.width / 2, pad + 14 * scale, 10 * scale, true, 'center');
      thY = pad + headerBarH;
      drawTableHeader();
      rowY = thY + thH;
    }
    rowY += 12 * scale;
  };
  const finishRow = () => {
    rowY += 5 * scale;
    doc.line(colX0, rowY, colX6, rowY, 0.6);
  };

  parsedItems.forEach((it: any, idx: number) => {
    const quantityDisplay = getSalesQuantityDisplay(it);
    const priceUnitSuffix = getSalesPriceUnitSuffix(it);
    const hasSec = Boolean(it.secondaryUom) && !getSalesQuantityOptions(it).length;
    const printedName = getPrintedItemName(it).toUpperCase();
    const qtyStr = `${quantityDisplay.quantity === '' ? 1 : quantityDisplay.quantity} ${quantityDisplay.uom}`.trim();
    const secRateStr = hasSec ? `Rs. ${Number(it.ratePerSqft || 0).toFixed(2)}/${it.secondaryUom}` : '';
    const unitPrice = Number(getSalesUnitPriceDisplay(it)) || 0;
    const unitRateStr = unitPrice > 0 ? `${unitPrice.toFixed(2)}${priceUnitSuffix ? `/${priceUnitSuffix}` : ''}` : '-';
    const totalStr = Number(it.total || it.priceOfQuantity || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 });

    startRow();
    doc.text(String(idx + 1), (colX0 + colX1) / 2, rowY, 7 * scale, false, 'center');
    doc.text(printedName.slice(0, 36), colX1 + 4, rowY, 7.5 * scale, true);
    doc.text(qtyStr, colX3 - 4, rowY, 7.5 * scale, true, 'right');
    doc.text(secRateStr, colX4 - 4, rowY, 6.8 * scale, false, 'right');
    doc.text(unitRateStr, colX5 - 4, rowY, 7 * scale, false, 'right');
    doc.text(totalStr, colX6 - 4, rowY, 7.5 * scale, true, 'right');

    finishRow();
  });

  charges.forEach(({ name, amount }) => {
    startRow();
    doc.text(name, colX1 + 4, rowY, 7.5 * scale, true);
    doc.text(amount.toLocaleString('en-IN', { minimumFractionDigits: 2 }), colX6 - 4, rowY, 7.5 * scale, true, 'right');
    finishRow();
  });

  // Dynamic blank padding rows with horizontal lines to fill empty table space
  if (rowY < tableBottomY) {
    const remainingH = tableBottomY - rowY;
    const blankRows = Math.floor(remainingH / (16 * scale));
    if (blankRows > 0) {
      const exactBlankH = remainingH / blankRows;
      for (let b = 0; b < blankRows; b++) {
        rowY += exactBlankH;
        doc.line(colX0, rowY, colX6, rowY, 0.4, [0.85, 0.85, 0.85]);
      }
    }
  }

  drawTableDividers(tableBottomY);

  // 5. Table Totals Footers
  let totY = tableBottomY;

  // Subtotal row
  doc.line(colX0, totY, colX6, totY, 1);
  totY += 10 * scale;
  doc.text('Taxable Value / Subtotal:', colX4 - 6, totY, 7 * scale, true, 'right');
  doc.text(`Rs. ${totalTaxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, colX6 - 4, totY, 7.5 * scale, false, 'right');
  totY += 4 * scale;
  doc.line(colX0, totY, colX6, totY, 0.6);

  // GST row
  if (totalGst > 0) {
    totY += 9.5 * scale;
    const baseVal = totalTaxable > 0 ? totalTaxable : 1;
    const halfTax = ((totalGst / baseVal) * 50).toFixed(1);
    doc.text(`CGST (${halfTax}%) + SGST (${halfTax}%):`, colX4 - 6, totY, 7 * scale, false, 'right');
    doc.text(`Rs. ${totalGst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, colX6 - 4, totY, 7.2 * scale, false, 'right');
    totY += 3.5 * scale;
    doc.line(colX0, totY, colX6, totY, 0.6);
  }

  // Round Off row
  if (hasRoundOff) {
    totY += 9 * scale;
    const roVal = Number(sale.roundOff);
    doc.text('Round Off:', colX4 - 6, totY, 7 * scale, false, 'right');
    doc.text(`${roVal >= 0 ? '+' : ''}${roVal.toFixed(2)}`, colX6 - 4, totY, 7 * scale, false, 'right');
    totY += 3 * scale;
    doc.line(colX0, totY, colX6, totY, 0.6);
  }

  // Grand Total row
  const grandTotal = Number(sale.invoiceAmount || totalTaxable);
  const grandRowH = 16 * scale;
  doc.rect(colX0, totY, contentW, grandRowH, true, true, [0.94, 0.94, 0.94]);
  doc.text('GRAND TOTAL:', colX4 - 11 * scale, totY + 11 * scale, 8 * scale, true, 'right');
  doc.text(`Rs. ${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, colX6 - 4, totY + 11 * scale, 9 * scale, true, 'right');
  doc.line(colX4, tableBottomY, colX4, totY + grandRowH, 0.8);
  totY += grandRowH;
  doc.line(colX0, totY, colX6, totY, 1.2);

  // 6. Payment Status & Settlement Box
  const settleSplitX = metaSplitX;
  const settleH = settlementH;
  doc.rect(pad, totY, contentW, settleH, true, true, [0.98, 0.98, 0.98]);

  // Left: Badge & Mode
  const pStatus = sale.paymentStatus || 'Unpaid';
  let badgeBg: [number, number, number] = [0.9, 0.9, 0.9];
  const badgeText = `STATUS: ${pStatus === 'Partially Paid' ? 'PARTIAL' : pStatus.toUpperCase()}`;
  if (pStatus === 'Paid') badgeBg = [0.15, 0.15, 0.15];
  else if (pStatus === 'Unpaid') badgeBg = [1, 1, 1];

  doc.rect(pad + 6, totY + 5 * scale, 88 * scale, 12 * scale, true, true, badgeBg);
  doc.text(badgeText, pad + 6 + 44 * scale, totY + 13.5 * scale, 6.5 * scale, true, 'center', pStatus === 'Paid' ? [1, 1, 1] : [0, 0, 0]);

  let payModeText = `Mode: ${pStatus === 'Unpaid' ? 'Credit' : parsedPaymentMode}`;
  if (parsedTxnId) payModeText += ` | Txn: ${parsedTxnId}`;
  doc.text(payModeText.slice(0, 48), pad + 6, totY + 28 * scale, 6.8 * scale, true);

  // Vertical Divider in Settlement Box
  doc.line(settleSplitX, totY, settleSplitX, totY + settleH, 1);

  // Right: Total, Paid, Balance Due
  const paidAmt = sale.paidAmount !== undefined ? Number(sale.paidAmount) : (pStatus === 'Paid' ? grandTotal : 0);
  const dueAmt = sale.dueAmount !== undefined ? Number(sale.dueAmount) : Math.max(0, grandTotal - paidAmt);

  let sry = totY + 9 * scale;
  doc.text('Total Bill Amount:', settleSplitX + 6, sry, 6.8 * scale);
  doc.text(`Rs. ${grandTotal.toFixed(2)}`, pad + contentW - 6, sry, 6.8 * scale, false, 'right');
  sry += 10 * scale;
  doc.text('Amount Paid / Received:', settleSplitX + 6, sry, 6.8 * scale);
  doc.text(`Rs. ${paidAmt.toFixed(2)}`, pad + contentW - 6, sry, 6.8 * scale, false, 'right');
  sry += 10 * scale;
  doc.text('Balance Due:', settleSplitX + 6, sry, 7.5 * scale, true);
  doc.text(`Rs. ${dueAmt.toFixed(2)}`, pad + contentW - 6, sry, 8 * scale, true, 'right');

  totY += settleH;
  doc.line(pad, totY, pad + contentW, totY, 1);

  // 7. Amount in Words
  doc.rect(pad, totY, contentW, wordsH, true, true, [0.98, 0.98, 0.98]);
  doc.text(`Amount Chargeable (in words): ${numberToWords(grandTotal)}`, pad + 6, totY + 11 * scale, 7 * scale, true);
  totY += wordsH;
  doc.line(pad, totY, pad + contentW, totY, 1);

  // 8. Bank Details vs Authorized Signatory
  const btmSplitX = metaSplitX;
  doc.line(btmSplitX, totY, btmSplitX, doc.height - pad, 1);

  // Left: Bank Details (ONLY IF includeBank === true)
  if (includeBank) {
    let by = totY + 10 * scale;
    doc.text('BANK DETAILS FOR PAYMENT (RTGS / NEFT / IMPS / UPI):', pad + 6, by, 6.2 * scale, true);
    by += 9 * scale;
    doc.text('Bank: HDFC Bank Ltd.  |  A/C: 50200084930219', pad + 6, by, 6.5 * scale);
    by += 8.5 * scale;
    doc.text('IFSC: HDFC0000214  |  Branch: Nandurbar Main Branch', pad + 6, by, 6.5 * scale, true);
    by += 8.5 * scale;
    doc.text('UPI ID: 9372722722@upi', pad + 6, by, 6.8 * scale, true);
  }

  // Right: Authorized Signatory
  const signY = doc.height - pad;
  doc.text('For SHRI SHARDA TRADERS', btmSplitX + 8, totY + 11 * scale, 8 * scale, true);
  doc.text('[ Authorised Signatory ]', (btmSplitX + pad + contentW) / 2, signY - 8 * scale, 6.5 * scale, false, 'center', [0.4, 0.4, 0.4]);

  return doc.build();
}

// Generate Printable Ledger Statement PDF
export function generateLedgerStatementPdf(statementData: LedgerStatement, includeBank = true): Uint8Array {
  const doc = new PdfDocument('A4');
  const pad = 24;
  const contentW = doc.width - pad * 2;
  const { client, summary, transactions } = statementData;

  // Outer Border
  doc.rect(pad, pad, contentW, doc.height - pad * 2, false, true);

  // Header
  let y = pad + 20;
  doc.text('SHRI SHARDA TRADERS', doc.width / 2, y, 14, true, 'center');
  y += 12;
  doc.text('Opp. Agrawal Bhavan, Nandurbar - 425412 | Phone: 9372722722', doc.width / 2, y, 8, false, 'center');
  y += 12;
  doc.text('CLIENT ACCOUNT STATEMENT', doc.width / 2, y, 11, true, 'center');
  y += 10;
  doc.line(pad, y, pad + contentW, y, 1);

  // Client Meta
  y += 14;
  doc.text(`Client / Party: ${client.name}`, pad + 10, y, 10, true);
  doc.text(`Date: ${new Date().toLocaleDateString('en-IN')}`, pad + contentW - 10, y, 8.5, false, 'right');
  y += 11;
  doc.text(`Group: ${client.groupName} | GSTIN: ${client.gstin || 'Unregistered'}`, pad + 10, y, 8, false);

  y += 8;
  doc.line(pad, y, pad + contentW, y, 0.8);

  // KPI Summary Boxes
  const boxW = contentW / 4;
  const boxH = 34;
  const boxY = y;

  doc.rect(pad, boxY, boxW, boxH, true, true, [0.96, 0.94, 0.98]);
  doc.text('TOTAL BILLED', pad + 8, boxY + 12, 7.5, true);
  doc.text(`Rs. ${Number(summary.totalBilled || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, pad + 8, boxY + 25, 9.5, true);

  doc.rect(pad + boxW, boxY, boxW, boxH, true, true, [0.93, 0.98, 0.94]);
  doc.text('TOTAL PAID', pad + boxW + 8, boxY + 12, 7.5, true);
  doc.text(`Rs. ${Number(summary.totalPaid || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, pad + boxW + 8, boxY + 25, 9.5, true);

  doc.rect(pad + boxW * 2, boxY, boxW, boxH, true, true, [0.99, 0.96, 0.92]);
  doc.text('NET DUE BALANCE', pad + boxW * 2 + 8, boxY + 12, 7.5, true);
  doc.text(`Rs. ${Number(summary.netClosingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} ${summary.netClosingBalanceType}`, pad + boxW * 2 + 8, boxY + 25, 9.5, true);

  doc.rect(pad + boxW * 3, boxY, boxW, boxH, true, true, [0.97, 0.97, 0.97]);
  doc.text('OPENING BAL', pad + boxW * 3 + 8, boxY + 12, 7.5, true);
  doc.text(`Rs. ${Number(client.openingBalance || 0).toFixed(2)} ${client.openingBalanceType}`, pad + boxW * 3 + 8, boxY + 25, 9.5, true);

  y = boxY + boxH;
  doc.line(pad, y, pad + contentW, y, 1);

  // Table Columns
  const cDate = pad + 8;
  const cVouch = pad + 72;
  const cPart = pad + 165;
  const cDebit = pad + 360;
  const cCredit = pad + 445;
  const cBal = pad + contentW - 8;

  const drawTableHeading = () => {
    y += 12;
    doc.text('Date', cDate, y, 8, true);
    doc.text('Invoice / Ref No', cVouch, y, 8, true);
    doc.text('Particulars / Details', cPart, y, 8, true);
    doc.text('Debit (Billed)', cDebit, y, 8, true, 'right');
    doc.text('Credit (Paid)', cCredit, y, 8, true, 'right');
    doc.text('Balance (Rs)', cBal, y, 8, true, 'right');
    y += 6;
    doc.line(pad, y, pad + contentW, y, 0.8);
  };
  drawTableHeading();

  const footerY = doc.height - pad - (includeBank ? 74 : 64);
  for (const t of transactions) {
    if (y + 20 >= footerY) {
      doc.addPage();
      doc.rect(pad, pad, contentW, doc.height - pad * 2, false, true);
      y = pad + 20;
      doc.text(`ACCOUNT STATEMENT - ${client.name}`, doc.width / 2, y, 11, true, 'center');
      y += 8;
      doc.line(pad, y, pad + contentW, y);
      drawTableHeading();
    }
    y += 11;
    doc.text(t.date || '', cDate, y, 7.5);
    doc.text(String(t.voucherNo || '-').slice(0, 16), cVouch, y, 7.5, true);
    doc.text(String(t.type || '').slice(0, 28), cPart, y, 7.5);
    doc.text(t.debit > 0 ? Number(t.debit).toFixed(2) : '-', cDebit, y, 7.5, false, 'right');
    doc.text(t.credit > 0 ? Number(t.credit).toFixed(2) : '-', cCredit, y, 7.5, false, 'right');
    doc.text(`${Number(t.runningBalance).toFixed(2)} ${t.runningBalanceType}`, cBal, y, 7.5, true, 'right');
  }

  // Footer Totals & Bank Details
  doc.line(pad, footerY, pad + contentW, footerY, 1);
  doc.text('GRAND TOTALS', pad + 10, footerY + 14, 8.5, true);
  const totals = [
    ['Total Billed', `Rs. ${summary.totalBilled.toFixed(2)}`],
    ['Total Paid', `Rs. ${summary.totalPaid.toFixed(2)}`],
    ['Closing Balance', `Rs. ${summary.netClosingBalance.toFixed(2)} ${summary.netClosingBalanceType}`],
  ];
  totals.forEach(([label, amount], index) => {
    const columnX = pad + (index + 1) * boxW;
    doc.line(columnX, footerY, columnX, footerY + 33, 0.5, [0.8, 0.8, 0.8]);
    doc.text(label, columnX + 10, footerY + 14, 8, true);
    doc.text(amount, columnX + 10, footerY + 26, 8.5, true);
  });

  // Bank & UPI Details (Left) + Signatory (Right)
  doc.line(pad, footerY + 33, pad + contentW, footerY + 33, 0.5, [0.8, 0.8, 0.8]);
  if (includeBank) {
    doc.text('PAYMENT VIA RTGS / NEFT / UPI:', pad + 10, footerY + 45, 7.5, true);
    doc.text('HDFC Bank Ltd., Nandurbar | A/C: 50200084930219', pad + 10, footerY + 55, 7.5);
    doc.text('IFSC: HDFC0000214 | UPI: 9372722722@upi', pad + 10, footerY + 65, 7.5);
  }

  const signatoryX = pad + 3 * boxW + 10;
  doc.text('For SHRI SHARDA TRADERS', signatoryX, footerY + 45, 7.5, true);
  doc.text('[ Authorised Signatory ]', signatoryX, footerY + (includeBank ? 65 : 55), 7, false, 'left', [0.4, 0.4, 0.4]);

  return doc.build();
}
