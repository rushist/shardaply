import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBusinessMutation, offlineDocumentPath, offlineRoutes } from './pwaRoutes';

test('new offline challan IDs edit through a cached static route without losing the ID', () => {
  assert.equal(offlineDocumentPath(new URL('https://erp.test/company/delivery-challans/offline-uuid/edit')), '/company/delivery-challans/create?edit=offline-uuid');
  assert.ok(offlineRoutes.includes('/company/delivery-challans/create'));
  assert.ok(offlineRoutes.includes('/company/sales/create'));
  assert.equal(offlineDocumentPath(new URL('https://erp.test/')), '/company/dashboard');
});
test('sync, auth, and reads cannot recursively trigger another upload', () => {
  for (const path of ['auth/login', 'auth/logout', 'sync', 'local-sync']) assert.equal(isBusinessMutation(new URL(`https://erp.test/api/${path}`), 'POST'), false);
  assert.equal(isBusinessMutation(new URL('https://erp.test/api/sales'), 'GET'), false);
  assert.equal(isBusinessMutation(new URL('https://erp.test/api/sales/payments'), 'POST'), true);
});
