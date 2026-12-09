import * as XLSX from 'xlsx';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

/** Inspect only the first sheet with bounded rows; never evaluate formulas or macros. */
export function inspectSpreadsheet(data: ArrayBuffer): number {
  if (data.byteLength > MAX_IMPORT_BYTES) throw new Error('Choose a spreadsheet smaller than 5 MB.');
  const workbook = XLSX.read(data, { type: 'array', sheetRows: MAX_IMPORT_ROWS + 2, bookVBA: false });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet?.['!ref']) throw new Error('The spreadsheet is empty.');
  const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref']);
  if (range.e.r - range.s.r > MAX_IMPORT_ROWS || range.e.c - range.s.c >= 100) throw new Error('Use at most 5,000 item rows and 100 columns per import.');
  return XLSX.utils.sheet_to_json(sheet).length;
}
