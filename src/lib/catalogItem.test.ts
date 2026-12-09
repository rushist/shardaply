import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchCatalogItems } from './catalogItem';

const items = [
  { id: 'marine', name: 'Marine Ply 18mm' },
  { id: 'door', name: 'Doors' },
  { id: 'ply18', name: 'Ply 18mm' },
  { id: 'fevicol', name: 'Fevicol 1kg' },
  { id: 'ply12', name: 'Ply 12mm' },
  { id: 'ply', name: 'Ply' },
];

test('typing pl filters the complete prefix and ranks Ply ahead of matches inside other names', () => {
  assert.deepEqual(searchCatalogItems(items, 'pl').map(item => item.id), ['ply', 'ply12', 'ply18', 'marine']);
  assert.deepEqual(searchCatalogItems(items, 'ply').map(item => item.id), ['ply', 'ply12', 'ply18', 'marine']);
});

test('a replacement query starts a fresh search without a native select type-ahead buffer', () => {
  assert.deepEqual(searchCatalogItems(items, 'd').map(item => item.id), ['door']);
  assert.deepEqual(searchCatalogItems(items, 'f').map(item => item.id), ['fevicol']);
  assert.deepEqual(searchCatalogItems(items, 'pl').map(item => item.id), ['ply', 'ply12', 'ply18', 'marine']);
});

test('case, spacing and full-width typed characters do not prevent item matches', () => {
  assert.deepEqual(searchCatalogItems(items, 'ＰＬ').map(item => item.id), ['ply', 'ply12', 'ply18', 'marine']);
  assert.deepEqual(searchCatalogItems(items, ' pLy 1 2 ').map(item => item.id), ['ply12']);
  assert.deepEqual(searchCatalogItems(items, '18').map(item => item.id), ['marine', 'ply18']);
});

test('empty queries, no matches and long catalogs give predictable results', () => {
  const catalog = Array.from({ length: 75 }, (_, index) => ({ id: String(index), name: `Item ${index + 1}` }));
  assert.equal(searchCatalogItems(catalog, '').length, 50);
  assert.equal(searchCatalogItems(catalog, '', 100).length, 75);
  assert.equal(searchCatalogItems(catalog, '', 0).length, 0);
  assert.deepEqual(searchCatalogItems(catalog, 'item 75').map(item => item.id), ['74']);
  assert.deepEqual(searchCatalogItems(catalog, 'does not exist'), []);
});

test('search retains the actual item records and distinguishes duplicate names without mutating the catalog', () => {
  const first = Object.freeze({ id: 'patti-pcs', name: 'Patti', unit: 'PCS' });
  const second = Object.freeze({ id: 'patti-ft', name: 'Patti', unit: 'FT' });
  const catalog = Object.freeze([first, second]);
  const matches = searchCatalogItems(catalog, 'pat');
  assert.equal(matches.length, 2);
  assert.equal(matches[0], first);
  assert.equal(matches[1], second);
  assert.deepEqual(catalog.map(item => item.id), ['patti-pcs', 'patti-ft']);
});
