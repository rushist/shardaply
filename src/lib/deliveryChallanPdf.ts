import { CHALLAN_DELIVERY_TERMS, challanPrintItems, type ChallanPrintData } from './deliveryChallan';
import { PdfDocument } from './pdfGenerator';

function wrapText(text: string, limit: number): string[] {
  return text.split(/\r?\n/).flatMap((paragraph) => {
    const words = paragraph.trim().split(/\s+/).flatMap((word) => {
      const parts = [];
      for (let index = 0; index < word.length; index += limit) parts.push(word.slice(index, index + limit));
      return parts;
    });
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      if (line && line.length + word.length + 1 > limit) {
        lines.push(line);
        line = '';
      }
      line = line ? `${line} ${word}` : word;
    }
    if (line) lines.push(line);
    return lines;
  });
}

export function generateDeliveryChallanPdf(data: ChallanPrintData) {
  const pdf = new PdfDocument('A4');
  const left = 20;
  const right = pdf.width - 20;
  const bottom = pdf.height - 20;
  const width = right - left;
  const middle = pdf.width / 2;
  const headings = ['No.', 'Item Description', 'HSN/SAC', 'Size', 'Quantity', 'Remarks'];
  const edges = [left, left + 26, right - 260, right - 194, right - 116, right - 55, right];
  let y = left;

  const drawTitle = (title: string) => {
    pdf.rect(left, y, width, 23, true, true, [0.95, 0.95, 0.95]);
    pdf.text(title, middle, y + 15, 11, true, 'center');
    y += 23;
  };

  const drawTableHeading = () => {
    pdf.rect(left, y, width, 19, true, true, [0.95, 0.95, 0.95]);
    for (const [index, heading] of headings.entries()) {
      pdf.text(heading, edges[index] + 5, y + 13, 8, true);
      if (index > 0) pdf.line(edges[index], y, edges[index], y + 19, 0.5);
    }
    y += 19;
  };

  const startContinuation = () => {
    pdf.addPage();
    y = left;
    drawTitle(`DELIVERY CHALLAN #${data.challanNumber} (continued)`);
    drawTableHeading();
  };

  drawTitle('DELIVERY CHALLAN / GOODS DISPATCH MEMO');
  const company = [
    'Shri Sharda Traders',
    'Wholesale & Retail: Commercial Plywood, Marine',
    'Ply, Veneers, Laminates, Flush Doors, Timber & Adhesives',
    'Near Sharda Vijay Saw Mill, Opp. Agrawal Bhavan',
    'Nandurbar 425412, Maharashtra (Code 27)',
    'Phone: 9372722722 / 9270702121',
  ];
  const metadata = [
    `Challan No. ${data.challanNumber}`,
    `Challan Date: ${data.challanDate}`,
    `Dispatch Time: ${data.timestamp}`,
    ...(data.invoiceReference ? [`Invoice Ref: ${data.invoiceReference}`] : []),
    ...(data.status ? [`Dispatch Status: ${data.status}`] : []),
    ...(data.transport ? [`Mode of Transport: ${data.transport}`] : []),
    'Document Type: Client / Consignee Copy',
  ].flatMap((line) => wrapText(line, 47));
  const drawColumns = (leftLines: string[], rightLines: string[]) => {
    const total = Math.max(leftLines.length, rightLines.length);
    for (let start = 0; start < total;) {
      if (y + 20 > bottom) {
        pdf.addPage();
        y = left;
        drawTitle('DELIVERY CHALLAN (continued)');
      }
      const count = Math.min(total - start, Math.floor((bottom - y - 8) / 12));
      const height = count * 12 + 8;
      pdf.rect(left, y, width, height);
      pdf.line(middle, y, middle, y + height);
      leftLines.slice(start, start + count).forEach((line, index) => {
        const isHeading = start + index === 0;
        pdf.text(line, left + 7, y + 13 + index * 12, isHeading ? 11 : 9, isHeading);
      });
      rightLines.slice(start, start + count).forEach((line, index) => {
        pdf.text(line, middle + 7, y + 13 + index * 12, 9, start + index === 0);
      });
      y += height;
      start += count;
    }
  };
  drawColumns(company, metadata);
  drawColumns(
    ['Consignee / Party', ...wrapText(data.partyName, 42), ...wrapText(data.billingAddress, 44),
      ...(data.gstin ? [`GSTIN: ${data.gstin}`] : []), ...(data.contact ? [`Contact: ${data.contact}`] : [])],
    ['Delivery / Unloading Site', ...wrapText(data.shippingAddress || data.billingAddress || 'Same as consignee address', 44)],
  );
  if (y + 39 > bottom) startContinuation();
  else drawTableHeading();

  const printable = challanPrintItems(data);
  for (const [index, item] of printable.entries()) {
    const size = item.size.replace(/′/g, "'").replace(/″/g, '"').replace(/×/g, 'x');
    const cells = [
      [String(index + 1)],
      wrapText(item.description.toUpperCase(), 42),
      wrapText(item.hsn, 11),
      wrapText(size, 15),
      wrapText(item.quantity, 11),
      ['[     ]'],
    ];
    const rows = Math.max(...cells.map((cell) => cell.length));
    for (let start = 0; start < rows;) {
      if (y + 20 > bottom) startContinuation();
      const available = Math.floor((bottom - y - 8) / 12);
      const count = Math.min(rows - start, available);
      if (start === 0 && rows > available && rows * 12 + 8 <= bottom - left - 42) {
        startContinuation();
        continue;
      }
      const height = count * 12 + 8;
      pdf.rect(left, y, width, height);
      for (const edge of edges.slice(1, -1)) pdf.line(edge, y, edge, y + height, 0.5);
      cells.forEach((lines, col) => lines.slice(start, start + count).forEach((line, row) => {
        pdf.text(line, edges[col] + 5, y + 13 + row * 12, 8.5, col === 1);
      }));
      y += height;
      start += count;
    }
  }

  const footerHeight = 115;
  if (y + footerHeight > bottom) {
    pdf.addPage();
    y = left;
    drawTitle(`DELIVERY CHALLAN #${data.challanNumber} (continued)`);
  }
  pdf.rect(left, y, width, footerHeight);
  pdf.text('Terms of Delivery / Consignee Acknowledgment', left + 8, y + 15, 9, true);
  pdf.text(`${printable.length} item ${printable.length === 1 ? 'line' : 'lines'}`, right - 8, y + 15, 8, false, 'right');
  CHALLAN_DELIVERY_TERMS.forEach((term, index) => pdf.text(`${index + 1}. ${term}`, left + 8, y + 29 + index * 11, 8));
  pdf.text('Receiver Name: ________________________', left + 8, y + 68, 8);
  pdf.text('Vehicle / Transporter No: ________________________', middle + 8, y + 68, 8);
  pdf.text("Receiver's Signature & Stamp", left + 8, y + 101, 8);
  pdf.text('For Shri Sharda Traders / Authorised Signatory', right - 8, y + 101, 8, true, 'right');
  return pdf.build();
}
