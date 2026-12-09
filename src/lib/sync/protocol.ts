export type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
export interface JsonObject { [key: string]: JsonValue }

export const syncTables = [
  'Company', 'UnitOfMeasurement', 'AccountGroup', 'Ledger', 'ItemGroup', 'Item',
  'ItemConfiguration', 'SaleInvoice', 'EstimateQuote', 'SaleReturn', 'DebitNote',
  'SalesOrder', 'DeliveryChallan', 'CreditNote', 'PurchaseInvoice', 'PurchaseOrder',
  'PurchaseReturn',
] as const;

export type SyncTable = typeof syncTables[number];
export type DeviceRole = 'laptop' | 'phone';

export interface SyncRecord {
  table: SyncTable;
  id: string;
  revision: number;
  deleted: boolean;
  data: JsonObject | null;
  warning?: string;
}

export interface SyncOperation {
  operationId: string;
  table: SyncTable;
  entityId: string;
  baseRevision: number;
  kind: 'put' | 'delete';
  data: JsonObject | null;
}

export interface SyncRequest {
  version: 1;
  deviceId: string;
  role: DeviceRole;
  cursor: number;
  operations: SyncOperation[];
  /** Browser clients keep their durable data in IndexedDB on either device. */
  storage?: 'browser' | 'sqlite';
  /** The laptop may seed the shared database once with its existing records. */
  bootstrap?: boolean;
  /** Laptop's legacy allocation floor, including numbers whose documents were deleted. Bootstrap only. */
  numberFloor?: number;
}

export interface SyncResult {
  operationId: string;
  status: 'applied' | 'conflict';
  record: SyncRecord;
  reason?: string;
}

export interface SyncChange {
  cursor: number;
  record: SyncRecord;
}

export interface SyncResponse {
  version: 1;
  cursor: number;
  hasMore: boolean;
  results: SyncResult[];
  changes: SyncChange[];
  /** Highest number ever accepted/reserved at bootstrap; retained after document deletion. */
  numberFloor?: number;
}

export const MAX_SYNC_BYTES = 8 * 1024 * 1024;
export const SYNC_PAGE_SIZE = 500;
