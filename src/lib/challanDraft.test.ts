import assert from 'node:assert/strict';
import test from 'node:test';
import { challanDraftKey, newChallanRequestId, readChallanDraft, type ChallanDraft } from './challanDraft';

test('drafts restore unfinished quantities, dates, units, and the retry identifier', () => {
  const draft: ChallanDraft = {
    version: 1,
    requestId: newChallanRequestId(),
    challanDate: '24-11-2026',
    partyName: 'Test Party',
    selectedPartyId: 'party-test',
    billingAddress: 'Billing address',
    shippingAddress: 'Shipping address',
    status: 'In Transit',
    items: [{
      id: 'line-1',
      itemName: 'Ply',
      quantity: '',
      length: 6,
      width: 3,
      dimUnit: 'ft',
      uom: 'SQF',
      primaryUom: 'PCS',
      secondaryUom: 'SQF',
      totalSqft: 0,
    }],
    updatedAt: '2026-11-26T10:30:00.000Z',
    savedAt: '2026-11-26T10:35:00.000Z',
  };
  const values = new Map([[challanDraftKey(), JSON.stringify(draft)]]);
  const storage = { getItem: (key: string) => values.get(key) ?? null };
  assert.deepEqual(readChallanDraft(storage, challanDraftKey()), draft);
  assert.equal(readChallanDraft(storage, challanDraftKey('saved-challan')), null);
  assert.notEqual(newChallanRequestId(), draft.requestId);
});

test('unavailable storage and corrupt drafts do not break the editor', () => {
  assert.equal(readChallanDraft({ getItem: () => '{broken' }, 'draft'), null);
  assert.equal(readChallanDraft({ getItem: () => '{"version":1}' }, 'draft'), null);
  assert.equal(readChallanDraft({ getItem: () => { throw new Error('Storage unavailable'); } }, 'draft'), null);
});
