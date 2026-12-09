import { requireApiAccess } from '@/lib/apiAuth';
import { connection, NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { generateSaleInvoicePdf } from '@/lib/pdfGenerator';
import { getInvoicePaperSize } from '@/lib/invoicePaper';

export async function GET(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  await connection();
  try {
    const { searchParams } = new URL(req.url);
    const invoiceNumber = searchParams.get('invoice') || searchParams.get('id');
    const paperSize = getInvoicePaperSize(searchParams.get('size'));

    if (!invoiceNumber) {
      return NextResponse.json({ error: 'Invoice parameter is required' }, { status: 400 });
    }

    const sale = await prisma.saleInvoice.findFirst({
      where: {
        OR: [
          { invoiceNumber },
          { id: invoiceNumber },
        ],
      },
    });

    if (!sale) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    // Bank details should NEVER be included by default unless explicitly requested
    let includeBank = false;
    if (searchParams.has('bank')) {
      includeBank = searchParams.get('bank') === 'true';
    } else if (sale.itemsJson) {
      try {
        const p = JSON.parse(sale.itemsJson);
        if (typeof p.includeBankDetails === 'boolean') {
          includeBank = p.includeBankDetails;
        }
      } catch {}
    }

    const pdfBytes = generateSaleInvoicePdf(sale, paperSize, includeBank);

    const cleanParty = (sale.partyName || 'Customer')
      .replace(/[/\\:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const cleanDate = (sale.invoiceDate || '')
      .replace(/[/\\:*?"<>|]/g, '-')
      .trim();
    const fileName = `${sale.invoiceNumber}-${cleanParty}-${cleanDate}.pdf`;

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${fileName}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('PDF generation error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Invoice PDF could not be generated.' }, { status: 500 });
  }
}
