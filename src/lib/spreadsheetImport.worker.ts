import { inspectSpreadsheet } from './spreadsheetImport';

const scope = globalThis as unknown as DedicatedWorkerGlobalScope;
scope.addEventListener('message', (event: MessageEvent<ArrayBuffer>) => {
  try { scope.postMessage({ count: inspectSpreadsheet(event.data) }); }
  catch (error) { scope.postMessage({ error: error instanceof Error ? error.message : 'Could not read the spreadsheet.' }); }
});
