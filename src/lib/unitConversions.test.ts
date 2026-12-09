import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getConvertedLineAmount, getFixedUnitFactor, getSecondaryPerPrimary, getUnitConversionLabel, roundConvertedQuantity } from './unitConversions';
import { getSalesItemUnitDefaults, reconcileCountUnitDraftLine, reconcileCountUnitQuantity } from './itemUnits';

test('pieces convert to exact dozens at every configured display precision', () => {
  for (const decimals of [0, 2, 4, 6]) {
    const factor = getSecondaryPerPrimary('PCS', 'DOZ-DOZENS', 12, 1);
    for (const [pieces, dozens] of [[12, 1], [24, 2], [36, 3], [48, 4], [120, 10]]) {
      assert.equal(roundConvertedQuantity(pieces * factor, decimals), dozens);
    }
  }
  assert.equal(getUnitConversionLabel('PCS', 'DOZ', 0.08), '12 PCS = 1 DOZ');
});
test('fixed dozen ratios override prematurely rounded metadata and work in both directions', () => {
  assert.equal(getSecondaryPerPrimary('PCS', 'DOZ', 1, 0.08), 1 / 12);
  assert.equal(getSecondaryPerPrimary('DOZ', 'PCS', 1, 12), 12);
  assert.equal(3 / getFixedUnitFactor('PCS', 'DOZ')!, 36);
  assert.equal(getFixedUnitFactor('BOX', 'PCS'), undefined);
  assert.equal(getSecondaryPerPrimary('BOX', 'PCS', 1, 200), 200);
});
test('sales selection preserves the divisor rather than storing 0.08 as a dozen factor', () => {
  const defaults = getSalesItemUnitDefaults({ name: 'Screw 38x8', primaryUom: { uqc: 'PCS' },
    secondaryUom: 'DOZ', conversionRate: 12, conversionSecondaryQty: 1, secondaryUomPrice: 10 }, 2, 2);
  assert.equal(defaults.sqftPerUnit, 1 / 12);
  assert.equal(36 * defaults.sqftPerUnit, 3);
  assert.equal(defaults.unitPrice, 0.83);
  assert.equal(getConvertedLineAmount(36, defaults.unitPrice, 'PCS', 'DOZ', defaults.ratePerSqft), 30);
});
test('dozen quotes round only the aggregate money and preserve manual piece prices', () => {
  assert.equal(getConvertedLineAmount(36, 0.83, 'PCS', 'DOZ', 10), 30);
  assert.equal(getConvertedLineAmount(25, 0.83, 'PCS', 'DOZ', 10), 20.83);
  assert.equal(getConvertedLineAmount(36, 0.8, 'PCS', 'DOZ', 9.6), 28.8);
  assert.equal(getConvertedLineAmount(2, 3300, 'PCS', 'SQF', 212.08), 6600);
});
test('unsaved screw drafts with 2.88 dozen recover to three with correct discounts and GST', () => {
  const draft = { uom: 'PCS', secondaryUom: 'DOZ', quantity: 36, sqftPerUnit: 0.08, totalSqft: 2.88,
    ratePerSqft: 10, unitPrice: 0.8, priceOfQuantity: 28.8, discountType: 'percentage', discountValue: 10,
    discountAmount: 2.88, conversionNote: '1 PCS = 0.08 DOZ', gstRate: 18, total: 30.59 };
  const corrected = reconcileCountUnitDraftLine(draft);
  assert.equal(corrected.sqftPerUnit, 1 / 12); assert.equal(corrected.totalSqft, 3);
  assert.equal(corrected.priceOfQuantity, 30); assert.equal(corrected.discountAmount, 3); assert.equal(corrected.total, 31.86);
  assert.equal(corrected.conversionNote, '12 PCS = 1 DOZ'); assert.equal(draft.totalSqft, 2.88);
});
test('other non-terminating ratios retain full precision too', () => {
  const defaults = getSalesItemUnitDefaults({ name: 'Hardware set', primaryUom: { uqc: 'PCS' }, secondaryUom: 'SET', conversionRate: 3, conversionSecondaryQty: 1 });
  assert.equal(defaults.sqftPerUnit, 1 / 3); assert.equal(3 * defaults.sqftPerUnit, 1);
});
test('saved bill counts can display three dozen without changing the issued amount', () => {
  const historical = { uom: 'PCS', secondaryUom: 'DOZ', quantity: 36, sqftPerUnit: 0.08, totalSqft: 2.88,
    unitPrice: 0.8, ratePerSqft: 10, priceOfQuantity: 28.8, total: 28.8 };
  const displayed = reconcileCountUnitQuantity(historical);
  assert.equal(displayed.totalSqft, 3); assert.equal(displayed.sqftPerUnit, 1 / 12);
  assert.equal(displayed.unitPrice, 0.8); assert.equal(displayed.priceOfQuantity, 28.8); assert.equal(displayed.total, 28.8);
});
