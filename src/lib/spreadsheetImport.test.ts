import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { inspectSpreadsheet, MAX_IMPORT_BYTES } from './spreadsheetImport';

const workbookBytes = (rows: unknown[][]): ArrayBuffer => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Items');
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
};
test('patched spreadsheet parser reads exports and rejects excessive file and table sizes', () => {
  assert.equal(XLSX.version, '0.20.3');
  assert.equal(inspectSpreadsheet(workbookBytes([['Item', 'Quantity'], ['Ply', 2], ['Nails', 0.75]])), 2);
  assert.throws(() => inspectSpreadsheet(new ArrayBuffer(MAX_IMPORT_BYTES + 1)), /5 MB/);
  assert.throws(() => inspectSpreadsheet(workbookBytes([['Item'], ...Array.from({ length: 5001 }, () => ['Ply'])])), /5,000/);
  assert.throws(() => inspectSpreadsheet(workbookBytes([Array.from({ length: 101 }, (_, index) => `Column ${index}`), ['Ply']])), /100 columns/);
});
