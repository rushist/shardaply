import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { randomUUID } from 'node:crypto';
import { allocateDocumentNumber, DocumentNumberError, nextDocumentNumber, withDocumentTransaction } from '@/lib/documentNumber';
import { dateInputValue, getSalePayments, parseSalePayment, paymentModes, paymentTotals, toPaise } from '@/lib/salePayments';
import { assertSaleReplay, assertSaleVersion, nextRecordTime, saleRequestId, SaleSaveError } from '@/lib/saleSave';
import { matchingPartyNames } from '@/lib/partyName';

export async function GET(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const paymentStatus = searchParams.get('paymentStatus');
    const partyName = searchParams.get('partyName');

    const where: any = {};
    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search } },
        { partyName: { contains: search } },
      ];
    }
    if (paymentStatus && paymentStatus !== 'All') {
      where.paymentStatus = paymentStatus;
    }
    if (partyName && partyName !== 'All') {
      const names = await prisma.saleInvoice.findMany({ distinct: ['partyName'], select: { partyName: true } });
      where.partyName = { in: matchingPartyNames(names, partyName) };
    }

    const sales = await prisma.saleInvoice.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    // Always sort by latest bill created first (createdAt descending),
    // and fallback to natural numeric invoice descending (e.g. 12, 11, 10, 9... instead of string "9" > "12")
    sales.sort((a: any, b: any) => {
      const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (timeA && timeB && timeA !== timeB) {
        return timeB - timeA;
      }
      const numA = parseInt(String(a.invoiceNumber).replace(/\D/g, ''), 10);
      const numB = parseInt(String(b.invoiceNumber).replace(/\D/g, ''), 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return numB - numA;
      }
      return String(b.invoiceNumber).localeCompare(String(a.invoiceNumber), undefined, { numeric: true });
    });

    return NextResponse.json(sales);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const requestId = saleRequestId(body);
    const {
      invoiceNumber,
      invoiceDate: requestedInvoiceDate = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }).replaceAll('/', '-'),
      partyName = 'Counter Sales',
      taxableValue = 0,
      cgst = 0,
      sgst = 0,
      igst = 0,
      roundOff = 0,
      invoiceAmount = 0,
      paidAmount = 0,
      dueAmount = 0,
      paymentStatus = 'Unpaid',
      paymentMode,
      upiId,
      transactionId,
      invoiceTime,
      itemsJson,
    } = body;

    const result = await withDocumentTransaction(async (db) => {
      const sourceNumber = typeof body.fromChallanNumber === 'string' ? body.fromChallanNumber.trim() : '';
      const sourceChallan = sourceNumber
        ? await db.deliveryChallan.findUnique({ where: { challanNumber: sourceNumber } })
        : null;
      const invoiceDate = sourceChallan?.challanDate || requestedInvoiceDate;
      if (requestId) {
        const recovered = await db.saleInvoice.findUnique({ where: { id: requestId } });
        if (recovered) {
          assertSaleReplay(recovered, { ...body, invoiceDate });
          return { sale: recovered, existed: true, nextNumber: await nextDocumentNumber(db) };
        }
      }
      if (sourceNumber && !sourceChallan) {
        throw new DocumentNumberError('The source delivery challan could not be found.');
      }
      if (sourceChallan?.billingStatus === 'Billed') {
        throw new DocumentNumberError(`This challan is already billed as invoice #${sourceChallan.invoiceNumber}. Open that invoice to edit it.`);
      }
      let finalInvoiceNumber = sourceNumber || String(invoiceNumber || '').trim();
      if (!sourceNumber && (body.createOnly === true || !finalInvoiceNumber)) {
        finalInvoiceNumber = await allocateDocumentNumber(db);
      }
      const reservedChallan = await db.deliveryChallan.findUnique({ where: { challanNumber: finalInvoiceNumber } });
      if (!sourceChallan && reservedChallan && reservedChallan.billingStatus !== 'Billed') {
        throw new DocumentNumberError('This number belongs to an unbilled challan. Use Convert to Bill from its register.');
      }

      // Compute Indian Standard Time (IST) timestamp if not sent
      const now = new Date();
      const istTimeStr =
        invoiceTime ||
        now.toLocaleString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour12: true,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }) + ' IST';

      const finalPaid = Number(paidAmount) || (paymentStatus === 'Paid' ? Number(invoiceAmount) : 0);
      const finalDue =
        paymentStatus === 'Paid'
          ? 0
          : paymentStatus === 'Unpaid'
          ? Number(invoiceAmount)
          : Math.max(0, Number(invoiceAmount) - finalPaid);

      const existing = await db.saleInvoice.findUnique({
        where: { invoiceNumber: finalInvoiceNumber },
      });

      if (sourceChallan && existing) {
        throw new DocumentNumberError('A sales invoice already uses this challan number. Open the existing invoice.');
      }
      if (body.id && (!existing || existing.id !== body.id)) {
        throw new DocumentNumberError('This invoice changed. Reload it before saving.');
      }
      if (existing) assertSaleVersion(existing, body.updatedAt);

      let payments = existing && (existing.paymentsJson || existing.paidAmount > 0 || existing.paymentStatus === 'Paid') ? getSalePayments(existing) : null;
      if (body.paymentDate !== undefined && !payments) {
        const payment = parseSalePayment({ date: body.paymentDate, amount: finalPaid, mode: paymentMode || 'Cash', reference: transactionId, upiId });
        if (!payment || toPaise(payment.amount) > toPaise(Number(invoiceAmount))) {
          throw new DocumentNumberError('Enter a valid payment date and an amount within the invoice total.', 400);
        }
        payments = [{ ...payment, id: randomUUID() }];
      }
      if (!payments && finalPaid > 0) {
        const payment = parseSalePayment({ date: dateInputValue(invoiceDate), amount: finalPaid, mode: paymentMode || 'Cash', reference: transactionId, upiId });
        if (!payment || !paymentModes.includes(payment.mode)) throw new DocumentNumberError('Enter a valid invoice date and payment mode before recording payment.', 400);
        payments = [{ ...payment, id: randomUUID() }];
      }
      if (body.additionalPayments !== undefined) {
        if (!Array.isArray(body.additionalPayments)) {
          throw new DocumentNumberError('Enter valid payment details.', 400);
        }
        payments ??= existing ? getSalePayments(existing) : [];
        const paymentIds = new Set(payments.map((payment) => payment.id));
        for (const entry of body.additionalPayments) {
          const payment = parseSalePayment(entry);
          if (!payment || !paymentModes.includes(payment.mode) ||
            typeof entry.id !== 'string' || !entry.id || entry.id.length > 100) {
            throw new DocumentNumberError('Enter a valid date, amount, and mode for each payment.', 400);
          }
          if (paymentIds.has(entry.id)) continue;
          payments.push({ ...payment, id: entry.id });
          paymentIds.add(entry.id);
        }
      }
      const recordedTotals = payments ? paymentTotals(Number(invoiceAmount), payments) : null;
      if (recordedTotals && toPaise(recordedTotals.paidAmount) > toPaise(Number(invoiceAmount))) {
        throw new DocumentNumberError('Total payments cannot exceed the invoice total.', 400);
      }
      const latestPayment = payments?.at(-1);

      const invoiceData = {
        updatedAt: new Date(nextRecordTime(existing?.updatedAt)),
        invoiceDate,
        partyName,
        taxableValue: Number(taxableValue) || 0,
        cgst: Number(cgst) || 0,
        sgst: Number(sgst) || 0,
        igst: Number(igst) || 0,
        roundOff: Number(roundOff) || 0,
        invoiceAmount: Number(invoiceAmount) || 0,
        paymentsJson: payments ? JSON.stringify(payments) : null,
        paidAmount: finalPaid,
        dueAmount: finalDue,
        paymentStatus,
        ...recordedTotals,
        paymentMode: recordedTotals ? latestPayment?.mode || null : paymentMode || (paymentStatus === 'Unpaid' ? null : 'Cash'),
        upiId: (recordedTotals ? latestPayment?.upiId : upiId) || null,
        transactionId: (recordedTotals ? latestPayment?.reference : transactionId) || null,
        invoiceTime: istTimeStr,
        itemsJson,
      };

      let sale;
      if (existing) {
        sale = await db.saleInvoice.update({
          where: { invoiceNumber: finalInvoiceNumber, updatedAt: existing.updatedAt, paymentsJson: existing.paymentsJson },
          data: invoiceData,
        });
      } else {
        sale = await db.saleInvoice.create({
          data: {
            ...(requestId ? { id: requestId } : {}),
            invoiceNumber: finalInvoiceNumber,
            ...invoiceData,
          },
        });
      }

      if (sourceChallan) {
        // Keep the original dispatch date and quantities when the challan is billed.
        await db.deliveryChallan.update({
          where: { id: sourceChallan.id, updatedAt: sourceChallan.updatedAt },
          data: { billingStatus: 'Billed', invoiceNumber: finalInvoiceNumber },
        });
      } else {
        const linkedChallan = await db.deliveryChallan.findFirst({
          where: { invoiceNumber: finalInvoiceNumber, billingStatus: 'Billed' },
        });
        const existingChallan = linkedChallan ?? reservedChallan;
        if (existingChallan || body.autoGenerateChallan !== false) {
          const details = itemsJson ? (typeof itemsJson === 'string' ? JSON.parse(itemsJson) : itemsJson) : {};
          const challanItems = (details.items || []).map((line: any) => ({
            itemId: line.itemId,
            itemName: line.itemName,
            hsnCode: line.hsnCode,
            hasDimensions: Boolean(Number(line.length) > 0 && Number(line.width) > 0),
            dimUnit: line.dimUnit,
            length: line.length,
            width: line.width,
            quantity: line.quantity,
            uom: line.uom,
            secondaryUom: line.secondaryUom,
            totalSqft: line.totalSqft,
            conversionNote: line.conversionNote,
          }));
          const challanData = {
            challanDate: existingChallan?.challanDate || invoiceDate,
            partyName,
            taxableValue: Number(taxableValue) || 0,
            cgst: Number(cgst) || 0,
            sgst: Number(sgst) || 0,
            igst: Number(igst) || 0,
            totalAmount: Number(invoiceAmount) || 0,
            status: existingChallan?.status || 'Dispatched',
            billingStatus: 'Billed',
            invoiceNumber: finalInvoiceNumber,
            itemsJson: JSON.stringify({
              items: challanItems,
              billingAddress: details.billingAddress || '',
              shippingAddress: details.shippingAddress || details.billingAddress || '',
              invoiceNumber: finalInvoiceNumber,
              invoiceTimestamp: istTimeStr,
            }),
          };
          if (existingChallan) {
            await db.deliveryChallan.update({ where: { id: existingChallan.id }, data: challanData });
          } else {
            await db.deliveryChallan.create({ data: { challanNumber: finalInvoiceNumber, ...challanData } });
          }
        }
      }
      return { sale, existed: Boolean(existing), nextNumber: await nextDocumentNumber(db) };
    });
    return NextResponse.json({ ...result.sale, nextNumber: result.nextNumber }, { status: result.existed ? 200 : 201 });
  } catch (error: any) {
    if (error instanceof DocumentNumberError || error instanceof SaleSaveError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error.code === 'P2025') {
      return NextResponse.json({ error: 'The invoice changed. Reload it before saving.' }, { status: 409 });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    let ids: string[] = [];
    const { searchParams } = new URL(req.url);
    const paramId = searchParams.get('id');
    const paramIds = searchParams.get('ids');

    if (paramId) {
      ids.push(paramId);
    } else if (paramIds) {
      ids.push(...paramIds.split(',').map((s) => s.trim()).filter(Boolean));
    } else {
      try {
        const body = await req.json();
        if (body.ids && Array.isArray(body.ids)) {
          ids = body.ids;
        } else if (body.id) {
          ids = [body.id];
        }
      } catch {}
    }

    if (ids.length === 0) {
      return NextResponse.json({ error: 'No IDs provided for deletion' }, { status: 400 });
    }

    // Find the invoices to get invoice numbers (to clean up linked delivery challans)
    const salesToDelete = await prisma.saleInvoice.findMany({
      where: {
        OR: [
          { id: { in: ids } },
          { invoiceNumber: { in: ids } },
        ],
      },
      select: { id: true, invoiceNumber: true },
    });

    const targetIds = salesToDelete.map((s) => s.id);
    const invoiceNumbers = salesToDelete.map((s) => s.invoiceNumber);

    // Delete sale invoices
    const result = await prisma.saleInvoice.deleteMany({
      where: { id: { in: targetIds } },
    });

    // Also remove matching delivery challans created with this invoice number
    if (invoiceNumbers.length > 0) {
      try {
        await prisma.deliveryChallan.deleteMany({
          where: { challanNumber: { in: invoiceNumbers } },
        });
      } catch (dcErr) {
        console.error('Error removing linked delivery challans on sale delete:', dcErr);
      }
    }

    return NextResponse.json({ success: true, count: result.count });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
