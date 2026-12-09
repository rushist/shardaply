import React from 'react';
import DynamicReportView from './DynamicReportView';

export async function generateStaticParams() {
  return [
    { type: 'trial-balance' },
    { type: 'balance-sheet' },
    { type: 'trading-pl' },
    { type: 'cash-flow' },
    { type: 'balance-sheet-vertical' },
    { type: 'ledger' },
    { type: 'day-book' },
    { type: 'broker' },
    { type: 'cash-bank' },
    { type: 'bank-reconciliation' },
    { type: 'uncleared-transactions' },
    { type: 'sales-party' },
    { type: 'sales-invoice' },
    { type: 'bill-profit' },
    { type: 'sales-monthly' },
    { type: 'delivery-challans' },
    { type: 'purchase-party' },
    { type: 'purchase-invoice' },
    { type: 'purchase-orders' },
    { type: 'purchase-monthly' },
    { type: 'purchase-to-sale' },
    { type: 'stock-summary' },
    { type: 'item-profit' },
    { type: 'party-sales-purchase' },
    { type: 'low-stock' },
    { type: 'serial-tracking' },
    { type: 'receivables-summary' },
    { type: 'receivables-ageing' },
    { type: 'receivables-outstanding' },
    { type: 'customer-master' },
    { type: 'payables-ageing' },
    { type: 'payables-outstanding' },
    { type: 'supplier-summary' },
    { type: 'supplier-master' },
  ];
}

export default function Page({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  return (
    <React.Suspense
      fallback={
        <div className="p-8 text-center text-xs text-zinc-500">
          <div className="inline-block animate-spin rounded-full h-6 w-6 border-2 border-[#420f48] border-t-transparent mb-2" />
          <p>Loading report view...</p>
        </div>
      }
    >
      <ReportContent params={params} />
    </React.Suspense>
  );
}

async function ReportContent({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  return <DynamicReportView reportType={type} />;
}
