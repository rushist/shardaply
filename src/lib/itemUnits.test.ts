import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getConfiguredItemUnits, getSalesItemUnitDefaults, reconcilePrimaryOnlyDraftLine } from './itemUnits';
import { getPrintedItemName } from './hsn';

const pcs = { name: 'PIECES', uqc: 'PCS' };
test('PCS-only door kits ignore leftover area values and secondary prices', () => {
  const defaults = getSalesItemUnitDefaults({ name: 'Kit Door 3mm', group: { name: 'Doors' }, primaryUom: pcs,
    secondaryUom: null, primaryUomPrice: 330, mrp: 330, secondaryUomPrice: 18.56,
    customLengthDefault: '80 in', customWidthDefault: '32 in', conversionSecondaryQty: 17.78 });
  assert.deepEqual(defaults, { primaryUom: 'PCS', secondaryUom: '', dimensionKind: 'none',
    dimUnit: 'ft', length: 0, width: 0, sqftPerUnit: 0, ratePerSqft: 0, unitPrice: 330 });
  assert.equal(2 * defaults.unitPrice, 660);
});
test('explicit SQF doors and plywood keep their configured area and pricing', () => {
  const door = getSalesItemUnitDefaults({ name: 'FRP Door', primaryUom: pcs, secondaryUom: 'SQF-SQUARE FEET',
    customLengthDefault: '84 in', customWidthDefault: '36 in', secondaryUomPrice: 160 });
  assert.equal(door.dimUnit, 'inch'); assert.equal(door.sqftPerUnit, 21); assert.equal(door.unitPrice, 3360);
  const ply = getSalesItemUnitDefaults({ name: 'Ply 12mm 6x3', primaryUom: pcs, secondaryUom: 'SQF', secondaryUomPrice: 56 });
  assert.equal(ply.dimUnit, 'ft'); assert.equal(ply.sqftPerUnit, 18); assert.equal(ply.unitPrice, 1008);
});
test('door/channel names cannot change a chosen ratio unit or primary unit', () => {
  const ratio = getSalesItemUnitDefaults({ name: 'Door Channel Kit', primaryUom: pcs, secondaryUom: 'SET-SETS',
    conversionRate: 1, conversionSecondaryQty: 2, secondaryUomPrice: 165 });
  assert.equal(ratio.secondaryUom, 'SET'); assert.equal(ratio.dimensionKind, 'none');
  assert.equal(ratio.length, 0); assert.equal(ratio.width, 0); assert.equal(ratio.sqftPerUnit, 2); assert.equal(ratio.unitPrice, 330);
  assert.equal(getConfiguredItemUnits({ name: 'Sheet', primaryUom: { uqc: 'SQF' }, secondaryUom: '' }).primaryUom, 'SQF');
});
test('configured inch channels retain length pricing', () => {
  const channel = getSalesItemUnitDefaults({ name: 'Channel 16 inch', primaryUom: pcs, secondaryUom: 'IN-INCHES', secondaryUomPrice: 26 });
  assert.equal(channel.length, 16); assert.equal(channel.width, 0); assert.equal(channel.unitPrice, 416);
});
test('an old unsaved forced-SQF draft becomes PCS-only without changing entered money', () => {
  const line = { itemId: 'kit', uom: 'PCS', secondaryUom: 'SQF', length: 80, width: 32,
    sqftPerUnit: 17.78, totalSqft: 35.56, ratePerSqft: 18.56, quantity: 2, unitPrice: 330,
    priceOfQuantity: 660, total: 660, conversionNote: '1 PCS (80×32) = 17.78 SQF' };
  const clean = reconcilePrimaryOnlyDraftLine(line, { name: 'Kit Door 3mm', primaryUom: pcs, secondaryUom: null });
  assert.equal(clean.secondaryUom, ''); assert.equal(clean.length, 0); assert.equal(clean.totalSqft, 0);
  assert.equal(clean.unitPrice, 330); assert.equal(clean.total, 660); assert.equal(clean.conversionNote, undefined);
  assert.equal(line.secondaryUom, 'SQF');
});
test('printing omits stale dimensions for primary-only rows and retains explicitly enabled dimensions', () => {
  const line = { itemName: 'Kit Door 3mm', length: 80, width: 32, secondaryUom: '' };
  assert.equal(getPrintedItemName(line), 'Kit Door 3mm');
  assert.equal(getPrintedItemName({ ...line, secondaryUom: 'SQF', hasDimensions: false }), 'Kit Door 3mm');
  assert.equal(getPrintedItemName({ ...line, hasDimensions: true }), 'Kit Door 3mm 80x32');
});
