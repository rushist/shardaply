import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getItemMasterConversion } from './itemMasterConversion';
import { getPurchaseItemUnitDefaults } from './purchaseUnits';

const screw = { id: 'screw', name: 'Screw 13x6', primaryUom: { name: 'PIECES', uqc: 'PCS' }, secondaryUom: 'DOZ-DOZENS',
  conversionRate: 1, conversionSecondaryQty: 0.08, purchaseSecondaryPrice: 10 };

test('Item Master shows and saves a whole-number fixed dozen ratio even from rounded old metadata', () => {
  const conversion = getItemMasterConversion('PCS', 'DOZ', 1, 0.08);
  assert.deepEqual(conversion, { primaryQuantity: 12, secondaryQuantity: 1, factor: 1 / 12, fixed: true });
  assert.deepEqual(getItemMasterConversion('DOZ', 'NOS', 1, 12), { primaryQuantity: 1, secondaryQuantity: 12, factor: 12, fixed: true });
});

test('Item Master prices use the complete entered ratio for non-fixed packaging units', () => {
  const conversion = getItemMasterConversion('BOX', 'PCS', 2, 48);
  assert.equal(conversion.factor, 24);
  assert.equal(conversion.factor * 3, 72);
  assert.equal(conversion.primaryQuantity, 2);
  assert.equal(conversion.secondaryQuantity, 48);
});

test('Purchases convert 36 pieces to 3 dozen and keep the ₹10 per dozen total at ₹30', () => {
  const defaults = getPurchaseItemUnitDefaults(screw, 36);
  assert.equal(defaults.sqftPerUnit, 1 / 12);
  assert.equal(defaults.totalSqft, 3);
  assert.equal(defaults.priceOfQuantity, 30);
  assert.equal(defaults.conversionNote, '12 PCS = 1 DOZ');
  assert.equal(defaults.length, 0);
  assert.equal(defaults.width, 0);
});

test('Purchases retain exact general ratios and preserve measured-unit defaults', () => {
  const boxes = getPurchaseItemUnitDefaults({ id: 'box', name: 'Bottle pack', primaryUom: { name: 'BOXES', uqc: 'BOX' },
    secondaryUom: 'BTL', conversionRate: 3, conversionSecondaryQty: 10, purchasePrice: 100 }, 3);
  assert.equal(boxes.sqftPerUnit, 10 / 3);
  assert.equal(boxes.totalSqft, 10);
  assert.equal(boxes.priceOfQuantity, 300);
  const ply = getPurchaseItemUnitDefaults({ id: 'ply', name: 'Ply 12mm 6x3', primaryUom: { name: 'PIECES', uqc: 'PCS' },
    secondaryUom: 'SQF', purchaseSecondaryPrice: 56 }, 2);
  assert.equal(ply.sqftPerUnit, 18);
  assert.equal(ply.totalSqft, 36);
  assert.equal(ply.priceOfQuantity, 2016);
});

test('Purchases leave PCS-only hardware dimensionless and keep its entered piece price', () => {
  const hardware = getPurchaseItemUnitDefaults({ id: 'kit', name: 'Door Kit', primaryUom: { name: 'PIECES', uqc: 'PCS' }, secondaryUom: null,
    purchasePrice: 330, purchaseSecondaryPrice: 18.56 }, 2);
  assert.equal(hardware.secondaryUom, '');
  assert.equal(hardware.sqftPerUnit, 0);
  assert.equal(hardware.totalSqft, 0);
  assert.equal(hardware.priceOfQuantity, 660);
});
