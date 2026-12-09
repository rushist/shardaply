import { accountBalances, financialSummary, stockBalances } from '../businessMetrics';
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Ledger, AccountGroup, Item, ItemGroup, UnitOfMeasurement, SaleInvoice, SaleReturn, DebitNote } from '../../generated/prisma/client';
import type { OfflineTables } from './database';
import type { JsonObject } from '../sync/protocol';
import { getSalePayments, toPaise } from '@/lib/salePayments';

function parseDate(dStr?: string): Date | null {
  if (!dStr) return null;
  const parts = dStr.split('-');
  if (parts.length === 3) {
    if (parts[0].length === 2 && parts[2].length === 4) {
      return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
    }
    if (parts[0].length === 4) {
      return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    }
  }
  const d = new Date(dStr);
  return isNaN(d.getTime()) ? null : d;
}

function isWithinRange(dateStr: string, start?: Date | null, end?: Date | null): boolean {
  if (!start && !end) return true;
  const d = parseDate(dateStr);
  if (!d) return true;
  if (start && d < start) return false;
  if (end) {
    const endOfDay = new Date(end);
    endOfDay.setHours(23, 59, 59, 999);
    if (d > endOfDay) return false;
  }
  return true;
}

export function reportFromTables(request: Request, tables: OfflineTables) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'trial-balance';
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');
    const ledgerId = searchParams.get('ledgerId');
    const period = { start: startDateParam, end: endDateParam };

    const startDate = startDateParam ? parseDate(startDateParam) : null;
    const endDate = endDateParam ? parseDate(endDateParam) : null;

    const byName = (a: JsonObject, b: JsonObject) => String(a.name).localeCompare(String(b.name));
    const newest = (a: { createdAt?: unknown }, b: { createdAt?: unknown }) => Date.parse(String(b.createdAt)) - Date.parse(String(a.createdAt));
    const ledgers = tables.Ledger.slice().sort(byName).map(row => ({ ...row, group: tables.AccountGroup.find(group => group.id === row.groupId) || null })) as unknown as (Ledger & { group: AccountGroup | null })[];
    const items = tables.Item.slice().sort(byName).map(row => ({ ...row, group: tables.ItemGroup.find(group => group.id === row.groupId) || null, primaryUom: tables.UnitOfMeasurement.find(unit => unit.id === row.primaryUomId) || null })) as unknown as (Item & { group: ItemGroup | null; primaryUom: UnitOfMeasurement | null })[];
    const sales = tables.SaleInvoice.slice().sort(newest) as unknown as SaleInvoice[];
    const returns = tables.SaleReturn.slice().sort(newest) as unknown as SaleReturn[];
    const debitNotes = tables.DebitNote.slice().sort(newest) as unknown as DebitNote[];

    // Filter transactions by date range
    const filteredSales = sales.filter((s) => isWithinRange(s.invoiceDate, startDate, endDate));
    const filteredReturns = returns.filter((r) => isWithinRange(r.invoiceDate, startDate, endDate));
    const filteredDebitNotes = debitNotes.filter((d) => isWithinRange(d.debitNoteDate, startDate, endDate));

    // 1. TRIAL BALANCE
    if (type === 'trial-balance') {
      const rows = accountBalances(tables, period);
      const totalClosingDr = rows.reduce((sum, row) => sum + row.closingDr, 0);
      const totalClosingCr = rows.reduce((sum, row) => sum + row.closingCr, 0);
      return Response.json({ reportName: 'Trial Balance', rows, summary: {
        totalClosingDr, totalClosingCr, difference: Math.abs(totalClosingDr - totalClosingCr), isBalanced: Math.abs(totalClosingDr - totalClosingCr) < 0.01,
      } });
    }

    // 2. TRADING AND PROFIT & LOSS ACCOUNT
    if (type === 'trading-pl') {
      const metrics = financialSummary(tables, period);
      const { openingStock: openingStockValue, closingStock: closingStockValue, sales: netSales, purchases: totalPurchases,
        directIncomes, directExpenses, indirectExpenses, indirectIncomes, grossProfit, netProfit } = metrics;
      const tradingCredit = netSales + directIncomes + closingStockValue;
      const tradingDebit = openingStockValue + totalPurchases + directExpenses;

      return Response.json({
        reportName: 'Trading and Profit & Loss Account',
        trading: {
          openingStock: openingStockValue,
          purchases: totalPurchases,
          directIncomes,
          directExpenses,
          grossProfit: grossProfit > 0 ? grossProfit : 0,
          grossLoss: grossProfit < 0 ? Math.abs(grossProfit) : 0,
          sales: netSales,
          closingStock: closingStockValue,
          totalTradingDebit: tradingDebit + (grossProfit > 0 ? grossProfit : 0),
          totalTradingCredit: tradingCredit + (grossProfit < 0 ? Math.abs(grossProfit) : 0),
        },
        profitAndLoss: {
          grossProfit: grossProfit > 0 ? grossProfit : 0,
          grossLoss: grossProfit < 0 ? Math.abs(grossProfit) : 0,
          indirectIncomes,
          indirectExpenses,
          netProfit: netProfit > 0 ? netProfit : 0,
          netLoss: netProfit < 0 ? Math.abs(netProfit) : 0,
        },
        chartData: [
          { name: 'Revenue (Sales)', value: netSales },
          { name: 'Cost of Stock', value: openingStockValue },
          { name: 'Purchases', value: totalPurchases },
          { name: 'Gross Profit', value: Math.max(0, grossProfit) },
          { name: 'Net Profit', value: Math.max(0, netProfit) },
        ],
      });
    }

    // 3. BALANCE SHEET
    if (type === 'balance-sheet' || type === 'balance-sheet-vertical') {
      const asOf = { end: endDateParam };
      const metrics = financialSummary(tables, asOf);
      const balances = accountBalances(tables, asOf);
      const group = (rows: { groupName: string; name: string; amount: number }[]) => {
        const groups = new Map<string, { groupName: string; items: { name: string; amount: number }[]; total: number }>();
        for (const row of rows) {
          const entry = groups.get(row.groupName) || { groupName: row.groupName, items: [], total: 0 };
          entry.items.push({ name: row.name, amount: row.amount }); entry.total += row.amount; groups.set(row.groupName, entry);
        }
        return [...groups.values()];
      };
      const permanent = balances.filter(row => !/sales? accounts?|purchase accounts?|income|expense|stock.in.hand/i.test(row.groupName));
      const assetsList = group(permanent.filter(row => row.closingDr > 0).map(row => ({ ...row, amount: row.closingDr })));
      const liabilitiesList = group(permanent.filter(row => row.closingCr > 0).map(row => ({ ...row, amount: row.closingCr })));
      assetsList.push({ groupName: 'Stock-in-Hand', items: [{ name: 'Closing Inventory Valuation', amount: metrics.closingStock }], total: metrics.closingStock });
      liabilitiesList.push({ groupName: 'Retained Profit / Loss', items: [{ name: 'Net profit / loss to date', amount: metrics.netProfit }], total: metrics.netProfit });
      const totalAssets = assetsList.reduce((sum, row) => sum + row.total, 0);
      const totalLiabilities = liabilitiesList.reduce((sum, row) => sum + row.total, 0);
      return Response.json({ reportName: type === 'balance-sheet-vertical' ? 'Vertical Balance Sheet' : 'Balance Sheet', assets: assetsList, liabilities: liabilitiesList,
        summary: { totalAssets, totalLiabilities, difference: Math.abs(totalAssets - totalLiabilities), isBalanced: Math.abs(totalAssets - totalLiabilities) < 0.01, netProfit: metrics.netProfit },
        chartData: [{ category: 'Liabilities', amount: totalLiabilities }, { category: 'Assets', amount: totalAssets }, { category: 'Debtors', amount: metrics.receivables }, { category: 'Stock Value', amount: metrics.closingStock }, { category: 'Bank/Cash', amount: metrics.cashBank }],
      });
    }

    // 4. CASH FLOW
    if (type === 'cash-flow') {
      const cashAccounts = accountBalances(tables, period).filter(row => row.kind === 'cash');
      const totalCashInflow = cashAccounts.reduce((sum, row) => sum + row.transactionDr, 0);
      const totalCashOutflow = cashAccounts.reduce((sum, row) => sum + row.transactionCr, 0);
      const openingCash = cashAccounts.reduce((sum, row) => sum + row.openingDr - row.openingCr, 0);
      const netCashChange = totalCashInflow - totalCashOutflow;
      const closingCash = openingCash + netCashChange;

      return Response.json({
        reportName: 'Cash Flow Statement',
        operating: {
          cashReceiptsFromCustomers: totalCashInflow,
          cashPaidToSuppliers: totalCashOutflow,
          operatingExpenses: 0,
          netOperatingCash: netCashChange,
        },
        investing: {
          capitalExpenditure: 0,
          netInvestingCash: 0,
        },
        financing: {
          capitalIntroduced: 0,
          drawings: 0,
          netFinancingCash: 0,
        },
        summary: {
          openingCashBank: openingCash,
          netChange: netCashChange,
          closingCashBank: closingCash,
        },
        chartData: [
          { name: 'Opening Cash/Bank', amount: openingCash },
          { name: 'Cash Inflow (Sales)', amount: totalCashInflow },
          { name: 'Closing Cash/Bank', amount: closingCash },
        ],
      });
    }

    // 5. LEDGER STATEMENT / REPORT
    if (type === 'ledger') {
      const selectedLedger = ledgers.find((l) => l.id === ledgerId) || ledgers[0];
      const ledgerName = selectedLedger ? selectedLedger.name : '';

      // Find all vouchers for this ledger
      const vouchers: { id: string; date: string; particulars: string; voucherType: string; voucherNo: string; debit: number; credit: number }[] = [];
      const openingBalance = selectedLedger?.openingBalance || 0;
      let periodOpening = toPaise(openingBalance) * (selectedLedger?.openingBalanceType === 'Cr' ? -1 : 1);
      let totalDr = 0;
      let totalCr = 0;

      if (selectedLedger) {
        // Match sales invoices
        sales.forEach((s) => {
          if (s.partyName.toLowerCase() === ledgerName.toLowerCase()) {
            vouchers.push({
              id: s.id,
              date: s.invoiceDate,
              particulars: 'Sales Invoice',
              voucherType: 'Sale',
              voucherNo: s.invoiceNumber,
              debit: s.invoiceAmount,
              credit: 0,
            });

            // Credit payment received against this invoice
            getSalePayments(s).forEach((payment, index) => {
              vouchers.push({
                id: `${s.id}-pay-${index + 1}`,
                date: payment.date.split('-').reverse().join('-'),
                particulars: `Payment Received (${payment.mode})`,
                voucherType: 'Receipt',
                voucherNo: `RCPT-${s.invoiceNumber}${index > 0 ? `-${index + 1}` : ''}`,
                debit: 0,
                credit: payment.amount,
              });
            });
          }
        });

        // Match sale returns
        returns.forEach((r) => {
          if (r.partyName.toLowerCase() === ledgerName.toLowerCase()) {
            vouchers.push({
              id: r.id,
              date: r.invoiceDate,
              particulars: 'Sales Return',
              voucherType: 'Sale Return',
              voucherNo: r.invoiceNumber,
              debit: 0,
              credit: r.invoiceAmount,
            });
          }
        });

        // Match debit notes
        debitNotes.forEach((d) => {
          if (d.partyName.toLowerCase() === ledgerName.toLowerCase()) {
            vouchers.push({
              id: d.id,
              date: d.debitNoteDate,
              particulars: 'Debit Note',
              voucherType: 'Debit Note',
              voucherNo: d.debitNoteNumber,
              debit: d.invoiceAmount,
              credit: 0,
            });
          }
        });
      }

      vouchers.sort((a, b) => (parseDate(a.date)?.getTime() || 0) - (parseDate(b.date)?.getTime() || 0));
      if (startDate) {
        for (const voucher of vouchers) {
          const date = parseDate(voucher.date);
          if (date && date < startDate) periodOpening += toPaise(voucher.debit) - toPaise(voucher.credit);
        }
      }
      let runningBalance = periodOpening;
      const vouchersWithBalances = vouchers.filter((v) => isWithinRange(v.date, startDate, endDate)).map((voucher) => {
        const debit = toPaise(voucher.debit);
        const credit = toPaise(voucher.credit);
        totalDr += debit;
        totalCr += credit;
        runningBalance += debit - credit;
        return { ...voucher, runningBalance: runningBalance / 100 };
      });

      return Response.json({
        reportName: 'Ledger Statement',
        ledgers: ledgers.map((l) => ({ id: l.id, name: l.name, group: l.group?.name })),
        currentLedger: selectedLedger,
        openingBalance: Math.abs(periodOpening) / 100,
        openingBalanceType: periodOpening >= 0 ? 'Dr' : 'Cr',
        vouchers: vouchersWithBalances,
        summary: {
          totalDebit: totalDr / 100,
          totalCredit: totalCr / 100,
          closingBalance: Math.abs(runningBalance) / 100,
          closingBalanceType: runningBalance >= 0 ? 'Dr' : 'Cr',
        },
      });
    }

    // 6. DAY BOOK
    if (type === 'day-book') {
      const entries: any[] = [];
      filteredSales.forEach((s) => {
        entries.push({
          id: s.id,
          date: s.invoiceDate,
          party: s.partyName,
          voucherType: 'Sale Invoice',
          voucherNo: s.invoiceNumber,
          taxableValue: s.taxableValue,
          tax: (s.cgst || 0) + (s.sgst || 0) + (s.igst || 0),
          debit: s.invoiceAmount,
          credit: 0,
        });
      });

      filteredReturns.forEach((r) => {
        entries.push({
          id: r.id,
          date: r.invoiceDate,
          party: r.partyName,
          voucherType: 'Sale Return',
          voucherNo: r.invoiceNumber,
          taxableValue: r.taxableValue,
          tax: (r.cgst || 0) + (r.sgst || 0) + (r.igst || 0),
          debit: 0,
          credit: r.invoiceAmount,
        });
      });

      filteredDebitNotes.forEach((d) => {
        entries.push({
          id: d.id,
          date: d.debitNoteDate,
          party: d.partyName,
          voucherType: 'Debit Note',
          voucherNo: d.debitNoteNumber,
          taxableValue: d.taxableValue,
          tax: (d.cgst || 0) + (d.sgst || 0) + (d.igst || 0),
          debit: d.invoiceAmount,
          credit: 0,
        });
      });

      // Sort entries by date descending
      entries.sort((a, b) => {
        const da = parseDate(a.date)?.getTime() || 0;
        const db = parseDate(b.date)?.getTime() || 0;
        return db - da;
      });

      const totalDebit = entries.reduce((acc, e) => acc + e.debit, 0);
      const totalCredit = entries.reduce((acc, e) => acc + e.credit, 0);

      return Response.json({
        reportName: 'Day Book',
        entries,
        summary: {
          totalEntries: entries.length,
          totalDebit,
          totalCredit,
          net: totalDebit - totalCredit,
        },
      });
    }

    // 7. PARTY WISE SALES REPORT
    if (type === 'sales-party') {
      const partyMap: { [party: string]: any } = {};

      filteredSales.forEach((s) => {
        const party = s.partyName || 'Counter Sales';
        if (!partyMap[party]) {
          partyMap[party] = {
            partyName: party,
            invoiceCount: 0,
            taxableValue: 0,
            cgst: 0,
            sgst: 0,
            igst: 0,
            totalAmount: 0,
            dueAmount: 0,
          };
        }
        partyMap[party].invoiceCount += 1;
        partyMap[party].taxableValue += s.taxableValue || 0;
        partyMap[party].cgst += s.cgst || 0;
        partyMap[party].sgst += s.sgst || 0;
        partyMap[party].igst += s.igst || 0;
        partyMap[party].totalAmount += s.invoiceAmount || 0;
        partyMap[party].dueAmount += s.dueAmount || 0;
      });

      const rows = Object.values(partyMap);
      const totalAmount = rows.reduce((acc, r) => acc + r.totalAmount, 0);
      const totalTaxable = rows.reduce((acc, r) => acc + r.taxableValue, 0);
      const totalDue = rows.reduce((acc, r) => acc + r.dueAmount, 0);

      return Response.json({
        reportName: 'Party Wise Sale Report',
        rows,
        summary: {
          totalParties: rows.length,
          totalTaxable,
          totalAmount,
          totalDue,
        },
        chartData: rows.slice(0, 8).map((r) => ({
          name: r.partyName.length > 15 ? r.partyName.substring(0, 15) + '...' : r.partyName,
          amount: r.totalAmount,
          taxable: r.taxableValue,
        })),
      });
    }

    // 8. INVOICE WISE SALES REPORT
    if (type === 'sales-invoice') {
      const rows = filteredSales.map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        invoiceDate: s.invoiceDate,
        partyName: s.partyName,
        taxableValue: s.taxableValue,
        cgst: s.cgst,
        sgst: s.sgst,
        igst: s.igst,
        roundOff: s.roundOff,
        invoiceAmount: s.invoiceAmount,
        dueAmount: s.dueAmount,
        paymentStatus: s.paymentStatus,
      }));

      const totalAmount = rows.reduce((acc, r) => acc + r.invoiceAmount, 0);
      const totalTaxable = rows.reduce((acc, r) => acc + r.taxableValue, 0);
      const totalTax = rows.reduce((acc, r) => acc + (r.cgst || 0) + (r.sgst || 0) + (r.igst || 0), 0);
      const totalDue = rows.reduce((acc, r) => acc + (r.dueAmount || 0), 0);

      return Response.json({
        reportName: 'Invoice Wise Sale Report',
        rows,
        summary: {
          totalInvoices: rows.length,
          totalTaxable,
          totalTax,
          totalAmount,
          totalDue,
        },
      });
    }

    // 9. MONTH WISE SALES REPORT
    if (type === 'sales-monthly') {
      const months = [
        'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'
      ];
      const monthMap: { [month: string]: { taxable: number; tax: number; total: number; count: number } } = {};
      months.forEach((m) => {
        monthMap[m] = { taxable: 0, tax: 0, total: 0, count: 0 };
      });

      filteredSales.forEach((s) => {
        const d = parseDate(s.invoiceDate);
        if (d) {
          const monthIndex = d.getMonth(); // 0 is Jan, 3 is Apr
          // Convert month index to FY month name
          const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const mName = monthNames[monthIndex];
          if (monthMap[mName]) {
            monthMap[mName].count += 1;
            monthMap[mName].taxable += s.taxableValue || 0;
            monthMap[mName].tax += (s.cgst || 0) + (s.sgst || 0) + (s.igst || 0);
            monthMap[mName].total += s.invoiceAmount || 0;
          }
        }
      });

      const rows = months.map((m) => ({
        month: m,
        ...monthMap[m],
      }));

      return Response.json({
        reportName: 'Month Wise Sale Report',
        rows,
        summary: {
          totalSales: rows.reduce((acc, r) => acc + r.total, 0),
          totalTaxable: rows.reduce((acc, r) => acc + r.taxable, 0),
          totalTax: rows.reduce((acc, r) => acc + r.tax, 0),
          totalCount: rows.reduce((acc, r) => acc + r.count, 0),
        },
        chartData: rows.map((r) => ({
          month: r.month,
          Sales: r.total,
          Taxable: r.taxable,
        })),
      });
    }

    // 10. STOCK SUMMARY & LOW STOCK REPORT
    if (type === 'stock-summary' || type === 'low-stock') {
      const quantities = new Map(stockBalances(tables, period).map(row => [row.id, row]));
      let rows = items.map((it) => {
        const rate = it.purchasePrice > 0 ? it.purchasePrice : it.openingStockRate || 0;
        const closingQty = quantities.get(it.id)?.closingQty ?? it.openingStockQty ?? 0;
        const stockValue = closingQty * rate;
        const reorderLevel = it.reorderLevel || 0;
        const isLow = closingQty <= reorderLevel && reorderLevel > 0;

        return {
          id: it.id,
          name: it.name,
          groupName: it.group?.name || 'General',
          uom: it.primaryUom?.name || 'NOS',
          hsnCode: it.hsnCode || '-',
          openingQty: quantities.get(it.id)?.openingQty ?? it.openingStockQty ?? 0,
          closingQty,
          valuationRate: rate,
          stockValue,
          reorderLevel,
          isLow,
          status: isLow ? 'Low Stock' : 'Sufficient',
        };
      });

      if (type === 'low-stock') {
        rows = rows.filter((r) => r.isLow);
      }

      const totalStockValue = rows.reduce((acc, r) => acc + r.stockValue, 0);
      const totalQty = rows.reduce((acc, r) => acc + r.closingQty, 0);

      // Group distribution for chart
      const groupDistribution: { [g: string]: number } = {};
      rows.forEach((r) => {
        groupDistribution[r.groupName] = (groupDistribution[r.groupName] || 0) + r.stockValue;
      });

      return Response.json({
        reportName: type === 'low-stock' ? 'Low Stock Report' : 'Stock Summary Report',
        rows,
        summary: {
          totalItems: rows.length,
          totalQty,
          totalStockValue,
          lowStockCount: rows.filter((r) => r.isLow).length,
        },
        chartData: Object.entries(groupDistribution).map(([name, value]) => ({
          name,
          value,
        })),
      });
    }

    // 11. BILL WISE PROFIT & ITEM WISE PROFIT
    if (type === 'bill-profit' || type === 'item-profit') {
      const rows = filteredSales.map((s) => {
        const saleAmt = s.taxableValue || 0;
        // Estimated standard hardware/plywood gross margin (approx 20% markup over cost)
        const estimatedCost = saleAmt * 0.8;
        const grossProfit = Math.max(0, saleAmt - estimatedCost);
        const marginPct = saleAmt > 0 ? ((grossProfit / saleAmt) * 100).toFixed(1) : '0';

        return {
          id: s.id,
          invoiceNumber: s.invoiceNumber,
          date: s.invoiceDate,
          partyName: s.partyName,
          saleAmount: saleAmt,
          estimatedCost,
          grossProfit,
          marginPct: `${marginPct}%`,
        };
      });

      const totalSales = rows.reduce((acc, r) => acc + r.saleAmount, 0);
      const totalCost = rows.reduce((acc, r) => acc + r.estimatedCost, 0);
      const totalProfit = rows.reduce((acc, r) => acc + r.grossProfit, 0);

      return Response.json({
        reportName: type === 'item-profit' ? 'Item Wise Profit Report' : 'Bill Wise Profit Report',
        rows,
        summary: {
          totalBills: rows.length,
          totalSales,
          totalCost,
          totalProfit,
          overallMargin: totalSales > 0 ? `${((totalProfit / totalSales) * 100).toFixed(1)}%` : '0%',
        },
        chartData: rows.slice(0, 10).map((r) => ({
          name: r.invoiceNumber,
          Sales: r.saleAmount,
          Profit: r.grossProfit,
        })),
      });
    }

    // 12. RECEIVABLES & PAYABLES AGEING & OUTSTANDING
    if (
      type === 'receivables-ageing' ||
      type === 'receivables-outstanding' ||
      type === 'receivables-summary' ||
      type === 'payables-ageing' ||
      type === 'payables-outstanding' ||
      type === 'supplier-summary'
    ) {
      const isReceivable = type.startsWith('receivables');
      const targetGroup = isReceivable ? 'customer' : 'supplier';

      const relevantLedgers = ledgers.filter((l) =>
        l.group?.name?.toLowerCase().includes(targetGroup)
      );

      const today = new Date();
      const rows = relevantLedgers.map((l) => {
        // Find matching invoices for receivables
        const partyInvoices = isReceivable
          ? filteredSales.filter(
              (s) => s.partyName.toLowerCase() === l.name.toLowerCase() && (s.dueAmount || 0) > 0
            )
          : [];

        const totalDue = isReceivable
          ? partyInvoices.reduce((acc, s) => acc + (s.dueAmount || 0), l.closingBalance || 0)
          : l.closingBalance || 0;

        let bucket0_30 = 0;
        let bucket31_60 = 0;
        let bucket61_90 = 0;
        let bucket90Plus = 0;

        if (partyInvoices.length > 0) {
          partyInvoices.forEach((inv) => {
            const invDate = parseDate(inv.invoiceDate) || today;
            const diffDays = Math.floor((today.getTime() - invDate.getTime()) / (1000 * 3600 * 24));
            if (diffDays <= 30) bucket0_30 += inv.dueAmount;
            else if (diffDays <= 60) bucket31_60 += inv.dueAmount;
            else if (diffDays <= 90) bucket61_90 += inv.dueAmount;
            else bucket90Plus += inv.dueAmount;
          });
        } else {
          // If balance from opening balance, place in 0-30 or >90
          bucket0_30 = totalDue;
        }

        return {
          id: l.id,
          name: l.name,
          groupName: l.group?.name || '',
          gstin: l.gstin || '-',
          totalDue,
          bucket0_30,
          bucket31_60,
          bucket61_90,
          bucket90Plus,
        };
      });

      const totalDue = rows.reduce((acc, r) => acc + r.totalDue, 0);
      const total0_30 = rows.reduce((acc, r) => acc + r.bucket0_30, 0);
      const total31_60 = rows.reduce((acc, r) => acc + r.bucket31_60, 0);
      const total61_90 = rows.reduce((acc, r) => acc + r.bucket61_90, 0);
      const total90Plus = rows.reduce((acc, r) => acc + r.bucket90Plus, 0);

      const title = isReceivable
        ? type === 'receivables-ageing'
          ? 'Receivables Ageing Report'
          : type === 'receivables-outstanding'
          ? 'Receivables Outstanding Report'
          : 'Customer Summary Report'
        : type === 'payables-ageing'
        ? 'Payables Ageing Report'
        : type === 'payables-outstanding'
        ? 'Payables Outstanding Report'
        : 'Supplier Summary Report';

      return Response.json({
        reportName: title,
        rows,
        summary: {
          totalParties: rows.length,
          totalDue,
          total0_30,
          total31_60,
          total61_90,
          total90Plus,
        },
        chartData: [
          { bucket: '0 - 30 Days', amount: total0_30 },
          { bucket: '31 - 60 Days', amount: total31_60 },
          { bucket: '61 - 90 Days', amount: total61_90 },
          { bucket: '90+ Days', amount: total90Plus },
        ],
      });
    }

    // 13. CASH & BANK REPORT
    if (type === 'cash-bank' || type === 'bank-reconciliation' || type === 'uncleared-transactions') {
      const bankCashLedgers = ledgers.filter((l) =>
        ['bank', 'cash'].some((k) => l.group?.name?.toLowerCase().includes(k))
      );

      const rows = bankCashLedgers.map((l) => ({
        id: l.id,
        name: l.name,
        type: l.group?.name?.toLowerCase().includes('cash') ? 'Cash' : 'Bank',
        openingBalance: l.openingBalance || 0,
        debit: 0,
        credit: 0,
        closingBalance: l.closingBalance || 0,
      }));

      const totalBalance = rows.reduce((acc, r) => acc + r.closingBalance, 0);

      return Response.json({
        reportName:
          type === 'bank-reconciliation'
            ? 'Bank Reconciliation Statement'
            : type === 'uncleared-transactions'
            ? 'Uncleared Transactions'
            : 'Cash/Bank Report',
        rows,
        summary: {
          totalAccounts: rows.length,
          totalBalance,
          cashTotal: rows.filter((r) => r.type === 'Cash').reduce((a, b) => a + b.closingBalance, 0),
          bankTotal: rows.filter((r) => r.type === 'Bank').reduce((a, b) => a + b.closingBalance, 0),
        },
        chartData: rows.map((r) => ({
          name: r.name,
          balance: r.closingBalance,
        })),
      });
    }

    // 14. CUSTOMER / SUPPLIER MASTER REPORT
    if (type === 'customer-master' || type === 'supplier-master' || type === 'broker') {
      const targetGroup =
        type === 'customer-master' ? 'customer' : type === 'supplier-master' ? 'supplier' : 'broker';
      const rows = ledgers
        .filter((l) => l.group?.name?.toLowerCase().includes(targetGroup))
        .map((l) => ({
          id: l.id,
          name: l.name,
          groupName: l.group?.name || '-',
          gstin: l.gstin || '-',
          pan: l.pan || '-',
          openingBalance: `${l.openingBalance} ${l.openingBalanceType}`,
          closingBalance: `${l.closingBalance} ${l.closingBalanceType}`,
          status: l.status ? 'Active' : 'Inactive',
        }));

      return Response.json({
        reportName:
          type === 'customer-master'
            ? 'Customer Master Report'
            : type === 'supplier-master'
            ? 'Supplier Master Report'
            : 'Broker Report',
        rows,
        summary: {
          totalRecords: rows.length,
        },
      });
    }

    // 15. DEFAULT / OTHER REPORTS (Delivery Challans, Purchase to Sale, Serial Tracking, etc.)
    return Response.json({
      reportName: type.replace(/-/g, ' ').toUpperCase(),
      rows: [],
      summary: {
        totalRecords: 0,
        totalAmount: 0,
      },
      chartData: [],
    });
  } catch (error: any) {
    if (error?.digest === 'NEXT_PRERENDER_INTERRUPTED') {
      throw error;
    }
    console.error('Error generating report:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}
