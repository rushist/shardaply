import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSalesItemUnitDefaults, reconcileCountUnitDraftLine, reconcileCountUnitQuantity, reconcilePrimaryOnlyDraftLine } from './itemUnits';
import { generateSaleInvoicePdf } from './pdfGenerator';
import { getSalesPriceUnitSuffix, getSalesQuantityDisplay, getSalesQuantityEquivalent, getSalesQuantityOptions, getSalesUnitPriceDisplay, getSalesUnitPriceField, isNailWeightLine, parseNailDotQuantity, salesQuantityToPrimary } from './salesQuantity';
import { getConvertedLineAmount } from './unitConversions';

const nail = { itemName: 'Nails 14x2', uom: 'KGS', secondaryUom: 'GMS', quantity: 0.75, quantityUom: 'GMS' };

test('nail quantities accept grams while retaining kilograms for storage and pricing', () => {
  const defaults = getSalesItemUnitDefaults({ name: nail.itemName, primaryUom: { uqc: 'KGS', name: 'KILOGRAMS' },
    secondaryUom: 'GMS-GRAMMES', conversionRate: 1, conversionSecondaryQty: 1000, primaryUomPrice: 140 });
  const quantity = Number(salesQuantityToPrimary(nail, '750'));
  assert.equal(quantity, 0.75);
  assert.equal(defaults.unitPrice, 140);
  assert.equal(getConvertedLineAmount(quantity, defaults.unitPrice, defaults.primaryUom, defaults.secondaryUom, defaults.ratePerSqft), 105);
  assert.deepEqual(getSalesQuantityDisplay({ ...nail, quantity }), { quantity: 750, uom: 'GMS' });
  assert.equal(getSalesPriceUnitSuffix(nail), 'KG');
});

test('editing the kilogram price does not round a per-gram rate into the bill total', () => {
  const quantity = Number(salesQuantityToPrimary(nail, 750));
  assert.equal(getConvertedLineAmount(quantity, 145, nail.uom, nail.secondaryUom, 0.15), 108.75);
  assert.equal(salesQuantityToPrimary(nail, '750.5'), 0.7505);
  assert.deepEqual(getSalesQuantityDisplay({ ...nail, quantity: 0.7505 }), { quantity: 750.5, uom: 'GMS' });
});

test('blank, zero and unfinished math entries remain editable', () => {
  assert.equal(salesQuantityToPrimary(nail, ''), '');
  assert.equal(salesQuantityToPrimary(nail, '0'), 0);
  assert.equal(salesQuantityToPrimary(nail, '750/2'), '750/2');
  assert.deepEqual(getSalesQuantityDisplay({ ...nail, quantity: '' }), { quantity: '', uom: 'GMS' });
  assert.deepEqual(getSalesQuantityDisplay({ ...nail, quantity: 0 }), { quantity: 0, uom: 'GMS' });
});

test('existing nail bills display grams without changing their stored quantity', () => {
  const savedLine = Object.freeze({ ...nail, uom: 'KGS-KILOGRAMS', secondaryUom: 'GMS-GRAMMES', quantity: '0.75' });
  assert.equal(isNailWeightLine(savedLine), true);
  assert.deepEqual(getSalesQuantityDisplay(savedLine), { quantity: 750, uom: 'GMS' });
  assert.equal(savedLine.quantity, '0.75');
});

test('piece-based nail products and other items keep their original quantity units', () => {
  for (const line of [
    { itemName: 'Nail Free', uom: 'PCS', secondaryUom: '', quantity: 2 },
    { itemName: 'NuttBolt 2 inch', uom: 'PCS', secondaryUom: '', quantity: 36 },
    { itemName: 'Adhesive', uom: 'KGS', secondaryUom: 'GMS', quantity: 0.75 },
  ]) {
    assert.equal(isNailWeightLine(line), false);
    assert.equal(salesQuantityToPrimary(line, '3'), '3');
    assert.deepEqual(getSalesQuantityDisplay(line), { quantity: line.quantity, uom: line.uom });
    assert.equal(getSalesPriceUnitSuffix(line), '');
  }
});

test('downloaded sales bills show the entered grams alongside the kilogram price at each paper size', () => {
  const sale = { invoiceNumber: 'TEST', invoiceDate: '07-12-2026', partyName: 'Test',
    taxableValue: 105, invoiceAmount: 105,
    itemsJson: JSON.stringify({ items: [{ ...nail, unitPrice: 140, ratePerSqft: 0.14, priceOfQuantity: 105, total: 105 }] }) };
  for (const paper of ['A4', 'A5', 'A6'] as const) {
    const pdf = new TextDecoder().decode(generateSaleInvoicePdf(sale, paper));
    assert.ok(pdf.startsWith('%PDF-'));
    assert.ok(pdf.includes('(750 GMS)'));
    assert.ok(pdf.includes('(140.00/KG)'));
    assert.ok(pdf.includes('(105.00)'));
    assert.ok(!pdf.includes('/GMS)'));
  }
});

test('KG/GMS switching preserves the physical weight and kilogram quote', () => {
  const kgLine = { ...nail, quantityUom: 'KG' };
  assert.deepEqual(getSalesQuantityOptions(kgLine), ['KG', 'GMS']);
  assert.deepEqual(getSalesQuantityDisplay(kgLine), { quantity: 0.75, uom: 'KG' });
  assert.equal(getSalesQuantityEquivalent(kgLine), '750 GMS');
  assert.equal(getSalesQuantityEquivalent(nail), '0.75 KG');
  assert.equal(salesQuantityToPrimary(kgLine, '0.75'), salesQuantityToPrimary(nail, '750'));
  assert.deepEqual(getSalesQuantityDisplay({ ...kgLine, quantityUom: undefined }), { quantity: 0.75, uom: 'KG' });
  const restored = JSON.parse(JSON.stringify(nail));
  assert.deepEqual(getSalesQuantityDisplay(restored), { quantity: 750, uom: 'GMS' });
});

test('each trailing dot adds exactly 250 grams, independently of the chosen display unit', () => {
  const cases: [string, number][] = [['.', 0.25], ['..', 0.5], ['...', 0.75], ['1 .', 1.25],
    ['1 ..', 1.5], ['1...', 1.75], ['1 . . .', 1.75], ['2....', 3]];
  for (const [input, kg] of cases) {
    assert.equal(parseNailDotQuantity(input), kg);
    for (const quantityUom of ['KG', 'GMS']) {
      const line = { ...nail, quantityUom };
      const quantity = Number(salesQuantityToPrimary(line, input));
      assert.equal(quantity, kg);
      assert.equal(getSalesQuantityDisplay({ ...line, quantity }).quantity, quantityUom === 'KG' ? kg : kg * 1000);
      assert.equal(getConvertedLineAmount(quantity, 140, line.uom, line.secondaryUom, 0.14), kg * 140);
    }
  }
  for (const input of ['', '1.25', '750.5', '1..5', '1.5..', '1+2', 'abc', '-1..']) {
    assert.equal(parseNailDotQuantity(input), null);
  }
  assert.equal(salesQuantityToPrimary({ ...nail, quantityUom: 'KG' }, '1.25'), 1.25);
});

test('screw piece and dozen entry uses one exact per-dozen quote', () => {
  const line = { itemName: 'Screw 50x8', uom: 'PCS', secondaryUom: 'DOZ', quantity: 36,
    unitPrice: 4.17, ratePerSqft: 50 };
  assert.deepEqual(getSalesQuantityOptions(line), ['PCS', 'DOZ']);
  assert.deepEqual(getSalesQuantityDisplay(line), { quantity: 36, uom: 'PCS' });
  assert.deepEqual(getSalesQuantityDisplay({ ...line, quantityUom: 'DOZ' }), { quantity: 3, uom: 'DOZ' });
  assert.equal(getSalesQuantityEquivalent(line), '3 DOZ');
  assert.equal(getSalesPriceUnitSuffix(line), 'DOZ');
  assert.equal(getSalesUnitPriceField(line), 'ratePerSqft');
  assert.equal(getSalesUnitPriceDisplay(line), 50);
  const quantity = Number(salesQuantityToPrimary({ ...line, quantityUom: 'DOZ' }, '3'));
  assert.equal(quantity, 36);
  assert.equal(getConvertedLineAmount(quantity, line.unitPrice, line.uom, line.secondaryUom, line.ratePerSqft), 150);
  assert.equal(getConvertedLineAmount(1, line.unitPrice, line.uom, line.secondaryUom, line.ratePerSqft), 4.17);
  assert.equal(getSalesUnitPriceDisplay({ ...line, ratePerSqft: '50/2' }), '50/2');
});

test('screws catalogued in dozens retain their catalog price and support piece entry', () => {
  const defaults = getSalesItemUnitDefaults({ name: 'Screw', primaryUom: { uqc: 'DOZ' }, mrp: 15 });
  assert.equal(defaults.primaryUom, 'DOZ');
  assert.equal(defaults.secondaryUom, 'PCS');
  assert.equal(defaults.unitPrice, 15);
  assert.equal(defaults.ratePerSqft, 1.25);
  const line = { itemName: 'Screw', uom: 'DOZ', secondaryUom: 'PCS', quantity: 3, unitPrice: 15, ratePerSqft: 1.25 };
  assert.equal(getSalesUnitPriceDisplay(line), 15);
  assert.equal(getSalesUnitPriceField(line), 'unitPrice');
  assert.deepEqual(getSalesQuantityDisplay({ ...line, quantityUom: 'PCS' }), { quantity: 36, uom: 'PCS' });
  assert.equal(salesQuantityToPrimary({ ...line, quantityUom: 'PCS' }, '36'), 3);
  assert.equal(getConvertedLineAmount(3, 15, 'DOZ', 'PCS', 1.25), 45);
});

test('screws without a secondary catalog unit acquire the fixed dozen conversion, without price-size guesses', () => {
  const defaults = getSalesItemUnitDefaults({ name: 'PTA Screw 19x7', primaryUom: { uqc: 'PCS' }, primaryUomPrice: 1.25 });
  assert.equal(defaults.secondaryUom, 'DOZ');
  assert.equal(defaults.sqftPerUnit, 1 / 12);
  assert.equal(defaults.unitPrice, 1.25);
  assert.equal(defaults.ratePerSqft, 15);
  assert.equal(getSalesUnitPriceDisplay({ itemName: 'Screw 25x6', uom: 'PCS', unitPrice: 1.25 }), 15);
  assert.deepEqual(getSalesQuantityOptions({ itemName: 'Nail Free', uom: 'PCS' }), []);
});

test('printed screw bills retain the selected unit and the per-dozen rate after JSON persistence', () => {
  const items = [{ itemName: 'Screw 50x8', uom: 'PCS', secondaryUom: 'DOZ', quantityUom: 'DOZ',
    quantity: 36, unitPrice: 4.17, ratePerSqft: 50, total: 150 },
    { ...nail, quantityUom: 'KG', quantity: 1.5, unitPrice: 140, total: 210 }];
  const sale = { invoiceNumber: 'TEST', taxableValue: 360, invoiceAmount: 360, itemsJson: JSON.stringify({ items }) };
  for (const paper of ['A4', 'A5', 'A6'] as const) {
    const pdf = new TextDecoder().decode(generateSaleInvoicePdf(sale, paper));
    assert.ok(pdf.includes('(3 DOZ)'));
    assert.ok(pdf.includes('(50.00/DOZ)'));
    assert.ok(pdf.includes('(150.00)'));
    assert.ok(pdf.includes('(1.5 KG)'));
    assert.ok(pdf.includes('(140.00/KG)'));
    assert.ok(pdf.includes('(210.00)'));
  }
});

test('reopening a screw draft keeps the exact dozen quote and chosen unit even without secondary catalog metadata', () => {
  const item = { name: 'PTA Screw 19x7', primaryUom: { uqc: 'PCS' }, secondaryUom: null };
  const savedLine = { itemName: item.name, itemId: 'test-screw', uom: 'PCS', secondaryUom: 'DOZ',
    quantityUom: 'DOZ', quantity: 36, unitPrice: 4.17, ratePerSqft: 50, priceOfQuantity: 150, total: 150 };
  const restored = reconcileCountUnitDraftLine(reconcilePrimaryOnlyDraftLine(JSON.parse(JSON.stringify(savedLine)), item));
  assert.equal(restored.secondaryUom, 'DOZ');
  assert.equal(restored.ratePerSqft, 50);
  assert.equal(restored.priceOfQuantity, 150);
  assert.equal(restored.total, 150);
  assert.deepEqual(getSalesQuantityDisplay(restored), { quantity: 3, uom: 'DOZ' });
  assert.deepEqual(getSalesQuantityDisplay(reconcileCountUnitQuantity(savedLine)), { quantity: 3, uom: 'DOZ' });
});
