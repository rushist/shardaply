/** Document routes downloaded together so new offline bills can be opened immediately. */
export const reportRoutes = [
  'trial-balance', 'balance-sheet', 'trading-pl', 'cash-flow', 'balance-sheet-vertical',
  'ledger', 'day-book', 'broker', 'cash-bank', 'bank-reconciliation', 'uncleared-transactions',
  'sales-party', 'sales-invoice', 'bill-profit', 'sales-monthly', 'delivery-challans',
  'purchase-party', 'purchase-invoice', 'purchase-orders', 'purchase-monthly', 'purchase-to-sale',
  'stock-summary', 'item-profit', 'party-sales-purchase', 'low-stock', 'serial-tracking',
  'receivables-summary', 'receivables-ageing', 'receivables-outstanding', 'customer-master',
  'payables-ageing', 'payables-outstanding', 'supplier-summary', 'supplier-master',
];

export const offlineRoutes = [
  '/company/dashboard', '/company/sales', '/company/sales/create',
  '/company/delivery-challans', '/company/delivery-challans/create',
  '/company/ledgers', '/company/groups', '/company/item-master', '/company/item-master/create',
  '/company/item-master-groups', '/company/unit-of-msrmnt', '/company/profile', '/company/settings',
  '/company/offline', '/company/purchases', '/company/purchase-orders', '/company/purchase-returns',
  '/company/sales-orders', '/company/sale-returns', '/company/credit-notes',
  '/company/expense-credit-notes', '/company/expense-debit-notes',
  '/company/income-estimate-quote', '/company/income-estimate-quote/create',
  '/company/income-debit-notes', '/company/income-debit-notes/create',
  '/company/reports/financial-reports', ...reportRoutes.map(type => `/company/reports/${type}`),
];

export function offlineDocumentPath(url: URL) {
  if (url.pathname === '/') return '/company/dashboard';
  const edit = url.pathname.match(/^\/company\/delivery-challans\/([^/]+)\/edit\/?$/);
  if (edit) return `/company/delivery-challans/create?edit=${encodeURIComponent(decodeURIComponent(edit[1]))}`;
  return url.pathname.replace(/\/$/, '') || '/';
}

export function isBusinessMutation(url: URL, method: string) {
  return url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase()) &&
    !/^\/api\/(auth|sync|local-sync)(\/|$)/.test(url.pathname);
}
