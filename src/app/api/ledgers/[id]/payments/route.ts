import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSalePayments, parseSalePayment, paymentModes, paymentTotals, toPaise } from '@/lib/salePayments';
import { nextRecordTime } from '@/lib/saleSave';
import { partyNameKey } from '@/lib/partyName';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { id } = await params;
    const body = await req.json();
    const payment = parseSalePayment(body);
    if (!payment || !paymentModes.includes(payment.mode) || typeof body.invoiceId !== 'string' ||
      typeof body.paymentId !== 'string' || !body.paymentId || body.paymentId.length > 100) {
      return NextResponse.json({ error: 'Enter a valid payment date, amount, and mode.' }, { status: 400 });
    }

    const ledger = await prisma.ledger.findUnique({ where: { id } });
    if (!ledger) return NextResponse.json({ error: 'Ledger not found.' }, { status: 404 });

    const sale = await prisma.saleInvoice.findUnique({ where: { id: body.invoiceId } });
    if (!sale || partyNameKey(sale.partyName) !== partyNameKey(ledger.name)) return NextResponse.json({ error: 'Invoice not found on this ledger.' }, { status: 404 });

    const payments = getSalePayments(sale);
    if (payments.some((entry) => entry.id === body.paymentId)) return NextResponse.json({ success: true });

    const { dueAmount } = paymentTotals(sale.invoiceAmount, payments);
    if (toPaise(payment.amount) > toPaise(dueAmount)) {
      return NextResponse.json({ error: 'Payment cannot exceed the outstanding invoice balance.' }, { status: 400 });
    }

    payments.push({ ...payment, id: body.paymentId });
    const updated = await prisma.saleInvoice.updateMany({
      where: { id: sale.id, updatedAt: sale.updatedAt, paymentsJson: sale.paymentsJson, partyName: sale.partyName },
      data: {
        updatedAt: new Date(nextRecordTime(sale.updatedAt)),
        ...paymentTotals(sale.invoiceAmount, payments),
        paymentMode: payment.mode,
        upiId: payment.upiId || null,
        transactionId: payment.reference || null,
        paymentsJson: JSON.stringify(payments),
      },
    });
    if (updated.count === 0) {
      return NextResponse.json({ error: 'The invoice changed. Try saving the payment again.' }, { status: 409 });
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error('Error recording ledger payment:', error);
    return NextResponse.json({ error: 'Could not record the payment.' }, { status: 500 });
  }
}
