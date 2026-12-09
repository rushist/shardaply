import { MAX_SYNC_BYTES, syncTables, type SyncOperation, type SyncRequest } from './protocol';
import { normalizeRecordData, SyncValidationError } from './records';
import { syncRecordFields } from './recordFields';

export function parseSyncRequest(value: unknown): SyncRequest {
  if (!value || typeof value !== 'object') throw new SyncValidationError('Invalid synchronization request.');
  const request = value as Partial<SyncRequest>;
  if (request.version !== 1 || typeof request.deviceId !== 'string' ||
      !/^[a-zA-Z0-9._:-]{8,160}$/.test(request.deviceId) ||
      (request.role !== 'laptop' && request.role !== 'phone') ||
      !Number.isSafeInteger(request.cursor) || request.cursor! < 0 ||
      !Array.isArray(request.operations) ||
      request.operations.length > (request.bootstrap ? 5000 : 500) ||
      (request.bootstrap !== undefined && typeof request.bootstrap !== 'boolean') ||
      (request.storage !== undefined && !['browser', 'sqlite'].includes(request.storage))) {
    throw new SyncValidationError('Invalid device, cursor, or synchronization batch.');
  }
  if (JSON.stringify(request).length > MAX_SYNC_BYTES) throw new SyncValidationError('The synchronization batch is too large.');
  if (request.numberFloor !== undefined && (!Number.isSafeInteger(request.numberFloor) || request.numberFloor < 0 || request.role !== 'laptop' || request.bootstrap !== true)) {
    throw new SyncValidationError('Only the laptop bootstrap may supply a valid document number floor.');
  }
  const ids = new Set<string>();
  for (const operation of request.operations) {
    if (!operation || typeof operation !== 'object' || typeof operation.operationId !== 'string' ||
        !/^[a-zA-Z0-9._:-]{8,200}$/.test(operation.operationId) || ids.has(operation.operationId) ||
        !syncTables.includes(operation.table) || typeof operation.entityId !== 'string' ||
        operation.entityId.length < 1 || operation.entityId.length > 200 ||
        !Number.isSafeInteger(operation.baseRevision) || operation.baseRevision < 0 ||
        operation.baseRevision > 2147483646 || (operation.kind !== 'put' && operation.kind !== 'delete')) {
      throw new SyncValidationError('Invalid synchronization operation.');
    }
    ids.add(operation.operationId);
    validateOperationData(operation);
  }
  return request as SyncRequest;
}

function validateOperationData(operation: SyncOperation) {
  if (operation.kind === 'delete') {
    if (operation.data !== null) throw new SyncValidationError('Deleted records must have null data.');
    return;
  }
  if (!operation.data || typeof operation.data !== 'object' || Array.isArray(operation.data) ||
      operation.data.id !== operation.entityId) {
    throw new SyncValidationError('A synchronized record must keep its original ID.');
  }
  const normalized = normalizeRecordData(operation.table, operation.entityId, operation.data);
  for (const [field, metadata] of Object.entries(syncRecordFields[operation.table])) {
    if (!metadata.nullable && normalized[field] === undefined) {
      throw new SyncValidationError(`The synchronized ${operation.table} is missing ${field}. Send the complete record.`);
    }
  }
}
