import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCatalogDimensionDefaults } from './catalogDimensionDefaults';

const piece = { id: 'fixture', name: 'Kit Door 3mm', primaryUom: { name: 'Pieces', uqc: 'PCS' }, group: { name: 'Door Hardware' } };
test('a PCS-only door kit never inherits door area defaults from its name or category', () => {
  const defaults = getCatalogDimensionDefaults({ ...piece, secondaryUom: null });
  assert.deepEqual({ primary: defaults.primaryUom, secondary: defaults.secondaryUom, enabled: defaults.hasDimensions, length: defaults.length, width: defaults.width },
    { primary: 'PCS', secondary: '', enabled: false, length: 0, width: 0 });
  assert.equal(getCatalogDimensionDefaults({ ...piece, name: 'Door kit 80x32', secondaryUom: '' }).hasDimensions, false);
});
test('configured area and inch units retain their actual dimension defaults', () => {
  const door = getCatalogDimensionDefaults({ ...piece, name: 'Flush Door 78x30', secondaryUom: 'SQF-SQUARE FEET' });
  assert.equal(door.hasDimensions, true); assert.equal(door.dimUnit, 'inch'); assert.equal(door.length, 78); assert.equal(door.width, 30);
  const customDoor = getCatalogDimensionDefaults({ ...piece, name: 'Flush Door', secondaryUom: 'SQF', customLengthDefault: '84 in', customWidthDefault: '36 in' });
  assert.equal(customDoor.length, 84); assert.equal(customDoor.width, 36);
  const sheet = getCatalogDimensionDefaults({ ...piece, name: 'Plywood 6x4', group: { name: 'Plywood' }, secondaryUom: 'SQF' });
  assert.equal(sheet.dimUnit, 'ft'); assert.equal(sheet.length, 6); assert.equal(sheet.width, 4);
  const channel = getCatalogDimensionDefaults({ ...piece, name: 'Channel 16 inch', secondaryUom: 'IN-INCHES' });
  assert.equal(channel.dimUnit, 'inch'); assert.equal(channel.length, 16); assert.equal(channel.width, 0);
});
test('other secondary units keep their configured ratio without inventing door or sheet dimensions', () => {
  const defaults = getCatalogDimensionDefaults({ ...piece, secondaryUom: 'SET-SETS', conversionRate: 1, conversionSecondaryQty: 2 });
  assert.equal(defaults.secondaryUom, 'SET'); assert.equal(defaults.hasDimensions, false); assert.equal(defaults.length, 0); assert.equal(defaults.width, 0);
  const primaryOnlyChannel = getCatalogDimensionDefaults({ ...piece, name: 'Channel 16', group: { name: 'Channels' }, secondaryUom: null });
  assert.equal(primaryOnlyChannel.hasDimensions, false); assert.equal(primaryOnlyChannel.secondaryUom, '');
});
