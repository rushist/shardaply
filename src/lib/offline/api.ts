import type { SaleInvoice } from '../../generated/prisma/client';
import { normalizeCatalogItemName } from '../catalogItem';
import { getInvoicePaperSize } from '../invoicePaper';
import { generateLedgerStatementPdf, generateSaleInvoicePdf } from '../pdfGenerator';
import { dateInputValue, getSalePayments, parseSalePayment, paymentModes, paymentTotals, toPaise, type SalePayment } from '../salePayments';
import { partyNameKey } from '../partyName';
import { normalizeRecordData } from '../sync/records';
import { syncRecordFields } from '../sync/recordFields';
import type { DeviceRole, JsonObject, SyncTable } from '../sync/protocol';
import { beginOfflineLogout, finishOfflineLogout, getOfflineStatus, markOfflineLogin, newOfflineId, offlineTransaction, setOfflineUser, type OfflineTransaction } from './database';
import { recordDefaults } from './defaults';
import { reportFromTables } from './reports';
import { dashboard, ledgerBalances, ledgerStatement, withRelations } from './views';
import { assertSaleReplay, assertSaleVersion, nextRecordTime, saleRequestId, SaleSaveError } from '../saleSave';

class OfflineApiError extends Error { constructor(message: string, public status = 400, public details?: JsonObject) { super(message); } }
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-ERP-Storage': 'device' } });
const text = (value: unknown, fallback = '') => typeof value === 'string' && value.trim() ? value.trim() : fallback;
const today = () => new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' }).replaceAll('/', '-');
const nowTime = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true }) + ' IST';
const numericFields = (body: JsonObject, fields: string[]) => Object.fromEntries(fields.map(key => [key, Number(body[key]) || 0]));
const taxFields = ['taxableValue', 'cgst', 'sgst', 'igst'];
let lastKnownRole: DeviceRole | undefined;
const sorted = (rows: JsonObject[], field = 'name') => rows.slice().sort((a, b) => String(a[field]).localeCompare(String(b[field]), undefined, { numeric: true }));
const recent = (rows: JsonObject[], field = 'invoiceNumber') => rows.slice().sort((a, b) => Date.parse(String(b.createdAt)) - Date.parse(String(a.createdAt)) || String(b[field]).localeCompare(String(a[field]), undefined, { numeric: true }));
const contains = (row: JsonObject, search: string, fields: string[]) => !search || fields.some(field => String(row[field] || '').toLowerCase().includes(search.toLowerCase()));
const stringJson = (value: unknown) => value == null ? null : typeof value === 'string' ? value : JSON.stringify(value);

function find(state: OfflineTransaction, table: SyncTable, id: unknown, alternate?: string) {
  const rows = state.rows(table);
  return rows.find(row => row.id === id) ?? (alternate ? rows.find(row => table === 'Ledger' && alternate === 'name'
    ? partyNameKey(row.name) === partyNameKey(id)
    : row[alternate] === id) : undefined);
}
function requireRecord(state: OfflineTransaction, table: SyncTable, id: unknown, alternate?: string) {
  const row = find(state, table, id, alternate);
  if (!row) throw new OfflineApiError('Record not found.', 404);
  return row;
}
function save(state: OfflineTransaction, table: SyncTable, data: JsonObject, existing?: JsonObject) {
  const now = nextRecordTime(existing?.updatedAt);
  const complete: JsonObject = { ...recordDefaults[table], ...existing, ...data, id: existing?.id || data.id || newOfflineId(), updatedAt: now };
  if ('createdAt' in syncRecordFields[table]) complete.createdAt = existing?.createdAt || now;
  // Whitelist scalar schema fields; API request flags and enriched relation objects never enter sync records.
  const filtered = Object.fromEntries(Object.entries(complete).filter(([key]) => key in syncRecordFields[table]).map(([key, value]) => {
    const field = syncRecordFields[table][key];
    if (value !== null && ['Float', 'Int'].includes(field.type)) return [key, Number(value)];
    return [key, value];
  })) as JsonObject;
  const record = normalizeRecordData(table, String(filtered.id), filtered);
  const unique = table === 'Item' || table === 'ItemConfiguration' ? null : table === 'Company' ? null : ['Ledger', 'ItemGroup', 'AccountGroup', 'UnitOfMeasurement'].includes(table) ? 'name' :
    table === 'DeliveryChallan' ? 'challanNumber' : table === 'EstimateQuote' ? 'documentNumber' : table === 'DebitNote' ? 'debitNoteNumber' : table === 'CreditNote' ? 'creditNoteNumber' :
      table === 'PurchaseReturn' ? 'returnNumber' : ['SalesOrder', 'PurchaseOrder'].includes(table) ? 'orderNumber' : 'invoiceNumber';
  if (unique && state.rows(table).some(row => row.id !== record.id && (table === 'Ledger'
    ? existing?.name !== record.name && partyNameKey(row.name) === partyNameKey(record.name)
    : row[unique] === record[unique]))) throw new OfflineApiError(`A record with this ${unique} already exists.`, 409);
  if (table === 'Ledger' && !find(state, 'AccountGroup', record.groupId)) throw new OfflineApiError('Select an existing account group.');
  if (table === 'Item' && (!find(state, 'ItemGroup', record.groupId) || !find(state, 'UnitOfMeasurement', record.primaryUomId))) throw new OfflineApiError('Select an existing item group and primary unit.');
  if (['ItemGroup', 'AccountGroup'].includes(table) && record.parentGroupId && !find(state, table, record.parentGroupId)) throw new OfflineApiError('Select an existing parent group.');
  state.put(table, record);
  return record;
}

function salePayments(sale: JsonObject): SalePayment[] {
  return getSalePayments(sale as unknown as SaleInvoice).map((payment, index) => ({ ...payment, id: payment.id || `legacy-${sale.id}-${index}` }));
}

function saveSale(state: OfflineTransaction, body: JsonObject) {
  const requestId = saleRequestId(body);
  const sourceNumber = text(body.fromChallanNumber);
  const source = sourceNumber ? requireRecord(state, 'DeliveryChallan', sourceNumber, 'challanNumber') : null;
  const invoiceDate = text(source?.challanDate) || text(body.invoiceDate);
  if (requestId) {
    const recovered = find(state, 'SaleInvoice', requestId);
    if (recovered) { assertSaleReplay(recovered, { ...body, invoiceDate: invoiceDate || today() }); return json({ ...recovered, nextNumber: state.nextNumber() }); }
  }
  if (source?.billingStatus === 'Billed') throw new OfflineApiError(`This challan is already billed as invoice #${source.invoiceNumber}. Open that invoice to edit it.`, 409);
  const requested = sourceNumber || text(body.invoiceNumber);
  const existing = !source && body.createOnly !== true ? find(state, 'SaleInvoice', requested, 'invoiceNumber') : undefined;
  if (body.id && (!existing || existing.id !== body.id)) throw new OfflineApiError('This invoice changed. Reload it before saving.', 409);
  if (existing) assertSaleVersion(existing, body.updatedAt);
  const invoiceNumber = sourceNumber || (existing ? String(existing.invoiceNumber) : state.nextNumber(true));
  if (source && find(state, 'SaleInvoice', invoiceNumber, 'invoiceNumber')) throw new OfflineApiError('A sales invoice already uses this challan number.', 409);
  const reserved = find(state, 'DeliveryChallan', invoiceNumber, 'challanNumber');
  if (!source && reserved && reserved.billingStatus !== 'Billed') throw new OfflineApiError('Convert this unbilled challan from its register.', 409);
  const invoiceAmount = Number(body.invoiceAmount) || 0;
  if (invoiceAmount < 0) throw new OfflineApiError('Invoice amount cannot be negative.');
  const payments = existing ? salePayments(existing) : [];
  if (!payments.length && Number(body.paidAmount || (body.paymentStatus === 'Paid' ? invoiceAmount : 0)) > 0) {
    const payment = parseSalePayment({ date: body.paymentDate || dateInputValue(invoiceDate || today()),
      amount: Number(body.paidAmount) || invoiceAmount, mode: body.paymentMode || 'Cash', reference: body.transactionId, upiId: body.upiId });
    if (!payment || !paymentModes.includes(payment.mode)) throw new OfflineApiError('Enter a valid payment date, amount, and mode.');
    payments.push({ ...payment, id: newOfflineId() });
  }
  if (body.additionalPayments !== undefined) {
    if (!Array.isArray(body.additionalPayments)) throw new OfflineApiError('Enter valid payment details.');
    const ids = new Set(payments.map(payment => payment.id));
    for (const entry of body.additionalPayments) {
      const payment = parseSalePayment(entry);
      const id = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry.id : null;
      if (!payment || !paymentModes.includes(payment.mode) || typeof id !== 'string' || !id || id.length > 100) throw new OfflineApiError('Enter a valid date, amount, and mode for each payment.');
      if (!ids.has(id)) { payments.push({ ...payment, id }); ids.add(id); }
    }
  }
  const totals = paymentTotals(invoiceAmount, payments);
  if (toPaise(totals.paidAmount) > toPaise(invoiceAmount)) throw new OfflineApiError('Total payments cannot exceed the invoice total.');
  const latest = payments.at(-1);
  const data: JsonObject = { invoiceNumber, invoiceDate: invoiceDate || text(existing?.invoiceDate) || today(),
    partyName: text(body.partyName, String(existing?.partyName || 'Counter Sales')), ...numericFields(body, [...taxFields, 'roundOff']), invoiceAmount,
    ...totals, paymentsJson: JSON.stringify(payments), paymentMode: latest?.mode || null, upiId: latest?.upiId || null, transactionId: latest?.reference || null,
    invoiceTime: text(body.invoiceTime, String(existing?.invoiceTime || nowTime())), itemsJson: stringJson(body.itemsJson ?? existing?.itemsJson) };
  const sale = save(state, 'SaleInvoice', { ...data, ...(requestId ? { id: requestId } : {}) }, existing);
  if (source) save(state, 'DeliveryChallan', { billingStatus: 'Billed', invoiceNumber }, source);
  else {
    const linked = state.rows('DeliveryChallan').find(row => row.invoiceNumber === invoiceNumber) || reserved;
    if (linked || body.autoGenerateChallan !== false) {
      let details: JsonObject = {};
      try { details = JSON.parse(String(data.itemsJson || '{}')); } catch { throw new OfflineApiError('Invalid invoice items.'); }
      const lines = Array.isArray(details.items) ? details.items : [];
      const fields = ['itemId', 'itemName', 'hsnCode', 'dimUnit', 'length', 'width', 'quantity', 'uom', 'secondaryUom', 'totalSqft', 'conversionNote'];
      const items = lines.filter(line => line && typeof line === 'object' && !Array.isArray(line)).map(line => {
        const row = line as JsonObject;
        return { ...Object.fromEntries(fields.filter(field => row[field] !== undefined).map(field => [field, row[field]])), hasDimensions: Number(row.length) > 0 && Number(row.width) > 0 };
      });
      save(state, 'DeliveryChallan', { challanNumber: invoiceNumber, challanDate: linked?.challanDate || data.invoiceDate, partyName: data.partyName,
        ...numericFields(data, taxFields), totalAmount: invoiceAmount, status: linked?.status || 'Dispatched', billingStatus: 'Billed', invoiceNumber,
        itemsJson: JSON.stringify({ items, billingAddress: details.billingAddress || '', shippingAddress: details.shippingAddress || details.billingAddress || '', invoiceNumber, invoiceTimestamp: data.invoiceTime }) }, linked);
    }
  }
  return json({ ...sale, nextNumber: state.nextNumber() }, existing ? 200 : 201);
}

function saveChallan(state: OfflineTransaction, body: JsonObject, method: string) {
  if (method === 'PATCH') {
    const existing = requireRecord(state, 'DeliveryChallan', body.id || body.challanNumber, body.id ? undefined : 'challanNumber');
    if (body.id && body.updatedAt !== existing.updatedAt) {
      if (['challanDate', 'partyName', 'status', 'itemsJson'].every(field => body[field] === existing[field])) return json(existing);
      throw new OfflineApiError('This challan changed. Reopen it from the register before saving.', 409);
    }
    if (!text(body.challanDate) || !text(body.partyName) || typeof body.itemsJson !== 'string') throw new OfflineApiError('Missing or invalid challan details.');
    return json(save(state, 'DeliveryChallan', Object.fromEntries(['challanDate', 'partyName', 'status', 'itemsJson'].map(field => [field, body[field]])), existing));
  }
  const requestId = body.createOnly === true ? body.requestId : null;
  if (requestId && (typeof requestId !== 'string' || !/^challan-[a-zA-Z0-9-]{8,100}$/.test(requestId))) throw new OfflineApiError('Invalid draft identifier. Reload the challan form.');
  if (requestId) {
    const saved = find(state, 'DeliveryChallan', requestId);
    if (saved) {
      if (saved.challanDate !== body.challanDate || saved.partyName !== body.partyName || saved.status !== (body.status || 'Dispatched') || saved.itemsJson !== stringJson(body.itemsJson))
        throw new OfflineApiError(`This draft was already saved as challan #${saved.challanNumber}. Open the saved challan to edit it.`, 409);
      return json(saved);
    }
  }
  const existing = body.createOnly !== true ? find(state, 'DeliveryChallan', text(body.challanNumber), 'challanNumber') : undefined;
  let number = existing?.challanNumber;
  if (!number && body.billingStatus === 'Billed') {
    const sale = find(state, 'SaleInvoice', body.invoiceNumber, 'invoiceNumber');
    if (!sale || body.invoiceNumber !== body.challanNumber) throw new OfflineApiError('A billed challan must use its sales invoice number.', 409);
    if (state.rows('DeliveryChallan').some(row => row.invoiceNumber === body.invoiceNumber)) throw new OfflineApiError('This invoice already has a delivery challan.', 409);
    number = body.invoiceNumber;
  }
  number ||= state.nextNumber(true);
  return json(save(state, 'DeliveryChallan', { ...(requestId ? { id: requestId } : {}), challanNumber: number,
    challanDate: text(body.challanDate, String(existing?.challanDate || today())), partyName: text(body.partyName, 'Counter Sales'),
    ...numericFields(body, [...taxFields, 'totalAmount']), status: text(body.status, 'Dispatched'), itemsJson: stringJson(body.itemsJson),
    billingStatus: existing?.billingStatus || (body.billingStatus === 'Billed' ? 'Billed' : 'Unbilled'), invoiceNumber: existing?.invoiceNumber || body.invoiceNumber || null }, existing), existing ? 200 : 201);
}

const catalog: Record<string, SyncTable> = { items: 'Item', ledgers: 'Ledger', groups: 'AccountGroup', 'item-groups': 'ItemGroup', units: 'UnitOfMeasurement', 'item-configuration': 'ItemConfiguration' };
const documents: Record<string, { table: SyncTable; number: string; date: string; prefix: string; party: string }> = {
  purchases: { table: 'PurchaseInvoice', number: 'invoiceNumber', date: 'invoiceDate', prefix: 'PUR', party: 'supplierName' },
  estimates: { table: 'EstimateQuote', number: 'documentNumber', date: 'documentDate', prefix: 'EST', party: 'partyName' },
  'sales-orders': { table: 'SalesOrder', number: 'orderNumber', date: 'orderDate', prefix: 'SO', party: 'partyName' },
  'purchase-orders': { table: 'PurchaseOrder', number: 'orderNumber', date: 'orderDate', prefix: 'PO', party: 'supplierName' },
  'sale-returns': { table: 'SaleReturn', number: 'invoiceNumber', date: 'invoiceDate', prefix: 'SR', party: 'partyName' },
  'purchase-returns': { table: 'PurchaseReturn', number: 'returnNumber', date: 'returnDate', prefix: 'PR', party: 'supplierName' },
  'debit-notes': { table: 'DebitNote', number: 'debitNoteNumber', date: 'debitNoteDate', prefix: 'DN', party: 'partyName' },
  'credit-notes': { table: 'CreditNote', number: 'creditNoteNumber', date: 'creditNoteDate', prefix: 'CN', party: 'partyName' },
};

function payment(state: OfflineTransaction, ledgerId: string, body: JsonObject) {
  const ledger = requireRecord(state, 'Ledger', ledgerId, 'name');
  const sale = requireRecord(state, 'SaleInvoice', body.invoiceId);
  if (partyNameKey(sale.partyName) !== partyNameKey(ledger.name)) throw new OfflineApiError('This invoice does not belong to the selected ledger.');
  const parsed = parseSalePayment(body);
  if (!parsed || !paymentModes.includes(parsed.mode) || !text(body.paymentId) || String(body.paymentId).length > 100) throw new OfflineApiError('Enter a valid date, amount, and mode for this payment.');
  const payments = salePayments(sale);
  if (payments.some(entry => entry.id === body.paymentId)) return json({ success: true });
  const totals = paymentTotals(Number(sale.invoiceAmount), payments);
  if (toPaise(parsed.amount) > toPaise(totals.dueAmount)) throw new OfflineApiError('Payment cannot exceed the remaining balance.');
  payments.push({ ...parsed, id: String(body.paymentId) });
  save(state, 'SaleInvoice', { paymentsJson: JSON.stringify(payments), ...paymentTotals(Number(sale.invoiceAmount), payments),
    paymentMode: parsed.mode, transactionId: parsed.reference || null, upiId: parsed.upiId || null }, sale);
  return json({ success: true }, 201);
}

function catalogApi(state: OfflineTransaction, resource: string, id: string | undefined, method: string, body: JsonObject, query: URLSearchParams) {
  const table = catalog[resource];
  const tables = state.tables();
  const enrich = (row: JsonObject) => ['Item', 'Ledger', 'AccountGroup', 'ItemGroup'].includes(table) ? withRelations(table as 'Item' | 'Ledger' | 'AccountGroup' | 'ItemGroup', row, state.tables()) : row;
  if (method === 'GET') {
    if (table === 'ItemConfiguration') return json(state.rows(table)[0] || { ...recordDefaults[table], id: 'default-config' });
    if (id) return json(enrich(requireRecord(state, table, id, table === 'Ledger' ? 'name' : undefined)));
    let rows: JsonObject[] = table === 'Ledger' ? ledgerBalances(tables) : state.rows(table).map(enrich);
    const search = query.get('search') || '';
    rows = rows.filter(row => contains(row, search, ['name', 'description', 'hsnCode', 'phone', 'gstin', 'pan', 'uqc', 'forGst']));
    const status = query.get('status');
    if (status && status !== 'All') rows = rows.filter(row => row.status === (status === 'true' || status === 'Active'));
    const groupName = query.get('group') || query.get('groupName');
    if (groupName && groupName !== 'All') rows = rows.filter(row => (row.group as JsonObject | null)?.name === groupName);
    return json(sorted(rows));
  }
  if (!['POST', 'PATCH', 'DELETE'].includes(method)) throw new OfflineApiError('Unsupported catalog action.', 405);
  const existing = id ? requireRecord(state, table, id, table === 'Ledger' ? 'name' : undefined) : table === 'ItemConfiguration' ? state.rows(table)[0] : undefined;
  if (method === 'DELETE') {
    if (!existing) throw new OfflineApiError('Record not found.', 404);
    if ((table === 'ItemGroup' && tables.Item.some(row => row.groupId === existing.id)) ||
        (table === 'AccountGroup' && tables.Ledger.some(row => row.groupId === existing.id)) ||
        (table === 'UnitOfMeasurement' && tables.Item.some(row => row.primaryUomId === existing.id))) throw new OfflineApiError('This record is used by another record and cannot be deleted.', 409);
    state.delete(table, String(existing.id)); return json({ success: true });
  }
  if (table !== 'ItemConfiguration' && !text(body.name ?? existing?.name)) throw new OfflineApiError('Name is required.');
  if (table === 'UnitOfMeasurement' && !text(body.uqc ?? existing?.uqc)) throw new OfflineApiError('UQC is required.');
  if (table === 'Item' && body.preventDuplicate === true) {
    const matches = tables.Item.filter(row => row.id !== existing?.id && normalizeCatalogItemName(String(row.name)) === normalizeCatalogItemName(String(body.name))).map(enrich);
    if (matches.length) throw new OfflineApiError('An item with this name already exists.', 409, { matches });
  }
  const data: JsonObject = { ...body };
  if (body.name !== undefined) data.name = text(body.name);
  if (['AccountGroup', 'ItemGroup'].includes(table) && !body.parentGroupId) data.parentGroupId = null;
  if (table === 'Item' && body.isDescriptionSame === true) data.description = data.name || existing?.name || '';
  if (table === 'Ledger' && !existing) { data.closingBalance = Number(body.openingBalance) || 0; data.closingBalanceType = body.openingBalanceType || 'Dr'; }
  if (table === 'UnitOfMeasurement') { data.uqc = text(body.uqc, String(existing?.uqc || '')).toUpperCase(); data.forGst = text(body.forGst, String(existing?.forGst || '')).toUpperCase(); }
  if (table === 'ItemConfiguration') data.id = 'default-config';
  if (table === 'Ledger' && existing && data.name && data.name !== existing.name) {
    const salesTables: SyncTable[] = ['SaleInvoice', 'SaleReturn', 'EstimateQuote', 'DebitNote', 'SalesOrder', 'DeliveryChallan', 'CreditNote'];
    const purchaseTables: SyncTable[] = ['PurchaseInvoice', 'PurchaseOrder', 'PurchaseReturn'];
    for (const target of [...salesTables, ...purchaseTables]) {
      const field = salesTables.includes(target) ? 'partyName' : 'supplierName';
      for (const row of state.rows(target)) if (row[field] === existing.name) save(state, target, { [field]: data.name }, row);
    }
  }
  return json(enrich(save(state, table, data, existing)), existing ? 200 : 201);
}

function documentApi(state: OfflineTransaction, resource: string, id: string | undefined, method: string, body: JsonObject, query: URLSearchParams) {
  const config = documents[resource];
  const rows = state.rows(config.table);
  const lookup = id || query.get('id') || query.get('docNo');
  if (method === 'GET') {
    if (lookup) return json(find(state, config.table, lookup, config.number) || null);
    return json(recent(rows.filter(row => contains(row, query.get('search') || '', [config.number, config.party])), config.number));
  }
  if (method === 'DELETE') { const row = requireRecord(state, config.table, lookup, config.number); state.delete(config.table, String(row.id)); return json({ success: true }); }
  if (method !== 'POST') throw new OfflineApiError('Unsupported document action.', 405);
  const existing = resource === 'estimates' ? find(state, config.table, body.id || body[config.number], config.number) : undefined;
  if (existing && resource === 'estimates' && body.createOnly === true) throw new OfflineApiError('This quotation number is already in use. Choose a new number or open the saved quotation to edit it.', 409);
  const number = existing?.[config.number] || text(body[config.number], `${config.prefix}-${state.metadata!.role === 'phone' ? 'P' : 'L'}-${newOfflineId().slice(0, 8)}`);
  const data: JsonObject = { ...body, [config.number]: number, [config.date]: text(body[config.date], String(existing?.[config.date] || today())),
    [config.party]: text(body[config.party], config.party === 'supplierName' ? 'General Supplier' : 'Counter Sales') };
  if ('itemsJson' in body) data.itemsJson = stringJson(body.itemsJson);
  return json(save(state, config.table, data, existing), existing ? 200 : 201);
}

function businessApi(state: OfflineTransaction, request: Request, body: JsonObject): Response {
  const url = new URL(request.url);
  const [, resource, encodedId, action] = url.pathname.slice(1).split('/');
  const id = encodedId ? decodeURIComponent(encodedId) : undefined;
  const method = request.method.toUpperCase();
  const query = url.searchParams;
  if (resource === 'auth' && id === 'me') return json({ authenticated: true, user: state.metadata!.user });
  if (resource === 'document-number' && method === 'GET') return json({ nextNumber: state.nextNumber() });
  if (resource === 'dashboard' && method === 'GET') return json(dashboard(state.tables()));
  if (resource === 'reports' && method === 'GET') return reportFromTables(request, state.tables());
  if (resource === 'ledgers' && id && action === 'payments' && method === 'POST') return payment(state, id, body);
  if (resource === 'ledgers' && id && ['statement', 'pdf'].includes(action) && method === 'GET') {
    const statement = ledgerStatement(id, state.tables());
    if (!statement) throw new OfflineApiError('Ledger not found.', 404);
    if (action === 'statement') return json(statement);
    const bytes = generateLedgerStatementPdf(statement, query.get('includeBank') !== 'false');
    return pdfResponse(bytes, `${statement.client.name}_Statement.pdf`);
  }
  if (resource === 'sales' && id === 'pdf' && method === 'GET') {
    const sale = requireRecord(state, 'SaleInvoice', query.get('invoice') || query.get('id'), 'invoiceNumber');
    let includeBank = query.get('bank') === 'true';
    if (!query.has('bank')) { try { includeBank = JSON.parse(String(sale.itemsJson || '{}')).includeBankDetails === true; } catch {} }
    return pdfResponse(generateSaleInvoicePdf(sale, getInvoicePaperSize(query.get('size')), includeBank), `${sale.invoiceNumber}-${sale.partyName}-${sale.invoiceDate}.pdf`);
  }
  if (catalog[resource]) {
    if (action) throw new OfflineApiError('This action is not available offline.', 501);
    return catalogApi(state, resource, id, method, body, query);
  }
  if (documents[resource]) return documentApi(state, resource, id, method, body, query);
  if (resource === 'delivery-challans') {
    if (method === 'GET') return json(recent(state.rows('DeliveryChallan').filter(row => (!query.get('id') || row.id === query.get('id')) &&
      (!query.get('challanNumber') || row.challanNumber === query.get('challanNumber')) && (!query.get('billingStatus') || row.billingStatus === query.get('billingStatus'))), 'challanNumber'));
    if (['POST', 'PATCH'].includes(method)) return saveChallan(state, body, method);
  }
  if (resource === 'sales') {
    if (method === 'GET') return json(recent(state.rows('SaleInvoice').filter(row => contains(row, query.get('search') || '', ['invoiceNumber', 'partyName']) &&
      (!query.get('partyName') || query.get('partyName') === 'All' || partyNameKey(row.partyName) === partyNameKey(query.get('partyName'))) &&
      (!query.get('paymentStatus') || query.get('paymentStatus') === 'All' || row.paymentStatus === query.get('paymentStatus')))));
    if (method === 'POST') return saveSale(state, body);
    if (method === 'DELETE') {
      const ids = query.get('id') ? [query.get('id')] : query.get('ids') ? query.get('ids')!.split(',') : Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [];
      if (!ids.length) throw new OfflineApiError('No IDs provided for deletion.');
      const sales = state.rows('SaleInvoice').filter(row => ids.includes(row.id) || ids.includes(row.invoiceNumber));
      for (const sale of sales) {
        state.delete('SaleInvoice', String(sale.id));
        for (const challan of state.rows('DeliveryChallan')) if (challan.invoiceNumber === sale.invoiceNumber || challan.challanNumber === sale.invoiceNumber) state.delete('DeliveryChallan', String(challan.id));
      }
      return json({ success: true, count: sales.length });
    }
  }
  if (resource === 'backup' && method === 'GET') return json({ version: 1, exportedAt: new Date().toISOString(), records: [...state.records.values()], pendingOperations: state.pending, conflicts: [...state.conflicts.values()] });
  throw new OfflineApiError('This action requires a connected server and is not supported on the offline device yet.', 501);
}

function pdfResponse(bytes: Uint8Array, filename: string) {
  return new Response(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), { headers: {
    'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(filename.replace(/[/\\:*?"<>|]/g, '_'))}`, 'Cache-Control': 'no-store' } });
}

const signedOut = () => json({ error: 'Sign in online to unlock this device.', authenticated: false, user: null }, 401);
async function confirmedLogout(response: Response) {
  if (!response.ok || response.headers.get('X-ERP-Logout-Pending') === '1') return false;
  try { return (await response.clone().json()).success === true; } catch { return false; }
}
async function flushPendingLogout(origin: string, networkFetch: typeof fetch) {
  try {
    const response = await networkFetch(new Request(new URL('/api/auth/logout', origin), { method: 'POST', credentials: 'same-origin', cache: 'no-store' }));
    if (!await confirmedLogout(response)) return false;
    await finishOfflineLogout(); return true;
  } catch { return false; }
}
async function verifiedNetworkUser(response: Response) {
  if (!response.ok) return null;
  try {
    const body = await response.clone().json();
    return body.authenticated === true && body.user && typeof body.user === 'object' && !Array.isArray(body.user) &&
      typeof body.user.username === 'string' && (typeof body.user.userId === 'string' || typeof body.user.id === 'string') ? body.user as JsonObject : null;
  } catch { return null; }
}

/** The service worker and window share this API facade and the same durable database. */
export async function offlineFetch(input: RequestInfo | URL, init?: RequestInit, networkFetch: typeof fetch = globalThis.fetch.bind(globalThis)): Promise<Response> {
  const origin = globalThis.location?.origin || 'http://localhost';
  const request = input instanceof Request ? new Request(input, init) : new Request(new URL(String(input), origin), init);
  const url = new URL(request.url);
  if (url.origin !== origin || !url.pathname.startsWith('/api/')) return networkFetch(request);
  let status: Awaited<ReturnType<typeof getOfflineStatus>>;
  try { status = await getOfflineStatus(); lastKnownRole = status.role; }
  catch {
    if (lastKnownRole) return json({ error: 'This device’s saved data is unavailable. Restore browser storage access before continuing.' }, 503);
    // Unprepared browsers use the server only for sign-in and device setup.
    return networkFetch(request);
  }
  if (!status.role) return networkFetch(request);
  if (url.pathname === '/api/auth/me' && (!status.ready || status.locked || status.requiresLogin || status.loginPendingAt)) {
    if (status.logoutPending) { await flushPendingLogout(origin, networkFetch); return signedOut(); }
    const explicitLogin = !!status.loginPendingAt && Date.now() - status.loginPendingAt < 5 * 60_000;
    if (status.requiresLogin && !explicitLogin) return signedOut();
    try {
      const response = await networkFetch(request);
      const user = await verifiedNetworkUser(response);
      if (user) await setOfflineUser(user, { explicitLogin });
      else if (explicitLogin && response.status === 401) await markOfflineLogin(false);
      if (response.ok && !user) return json({ error: 'The server session could not be verified.', authenticated: false, user: null }, 502);
      return response;
    } catch { return signedOut(); }
  }
  const authNetwork = /^\/api\/(sync|local-sync)(\/|$)/.test(url.pathname) || /^\/api\/auth\/(login|logout)$/.test(url.pathname);
  if (authNetwork) {
    if (url.pathname === '/api/auth/logout') {
      await beginOfflineLogout();
      try {
        const response = await networkFetch(request);
        if (await confirmedLogout(response)) { await finishOfflineLogout(); return response; }
      } catch { /* Keep the pending cookie invalidation durable until reconnection. */ }
      const response = json({ success: true }); response.headers.set('X-ERP-Logout-Pending', '1'); return response;
    }
    if (url.pathname === '/api/auth/login') {
      if (status.logoutPending && !await flushPendingLogout(origin, networkFetch)) return json({ error: 'Connect to finish signing out, then sign in again.' }, 503);
      await markOfflineLogin(true);
    }
    const response = await networkFetch(request);
    if (url.pathname === '/api/auth/login' && response.ok) {
      try {
        const result = await response.clone().json();
        if (result.success && result.user) await setOfflineUser(result.user, { explicitLogin: true });
        else await markOfflineLogin(false);
      } catch {
        // Native forms can redirect to HTML. Validate the resulting server session before unlocking.
        try {
          const verified = await networkFetch(new Request(new URL('/api/auth/me', origin), { credentials: 'same-origin', cache: 'no-store' }));
          const user = await verifiedNetworkUser(verified);
          if (user) await setOfflineUser(user, { explicitLogin: true });
          else if (verified.status === 401) await markOfflineLogin(false);
        } catch { /* An opaque navigation redirect is verified by the next /auth/me call. */ }
      }
    } else if (url.pathname === '/api/auth/login' && response.status >= 400) {
      await markOfflineLogin(false);
    }
    return response;
  }
  if (!status.ready) return json({ error: 'Connect once and finish setting up this device before using its offline data.' }, 503);
  if (status.locked) return json({ error: 'Sign in to unlock this device.', authenticated: false, user: null }, 401);
  try {
    let body: JsonObject = {};
    if (!['GET', 'HEAD'].includes(request.method)) {
      const source = await request.text();
      if (source) { const parsed: unknown = JSON.parse(source); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new OfflineApiError('Expected a JSON object.'); body = parsed as JsonObject; }
    }
    return await offlineTransaction(!['GET', 'HEAD'].includes(request.method), state => {
      if (!state.metadata?.ready || state.metadata.locked) throw new OfflineApiError('Sign in to unlock this device.', 401);
      return businessApi(state, request, body);
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Offline save failed.', ...(error instanceof OfflineApiError ? error.details : {}) }, (error instanceof OfflineApiError || error instanceof SaleSaveError) ? error.status : 400);
  }
}
