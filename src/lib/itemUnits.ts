import { getShortUom } from './units';
import { getConvertedLineAmount, getFixedUnitFactor, getSecondaryPerPrimary, getUnitConversionLabel, roundConvertedQuantity } from './unitConversions';

export interface ConfiguredUnitItem {
  name?: string;
  group?: { name: string } | null;
  primaryUom?: { uqc?: string | null; name?: string | null } | null;
  secondaryUom?: string | null;
}

/** Names describe dimension defaults; only the catalog's chosen units enable conversion. */
export function getConfiguredItemUnits(item: ConfiguredUnitItem) {
  const primaryUom = getShortUom(item.primaryUom?.uqc || item.primaryUom?.name) || 'PCS';
  const secondaryUom = getShortUom(item.secondaryUom);
  const door = /door/i.test(`${item.name || ''} ${item.group?.name || ''}`);
  const dimensionKind: 'area-inch' | 'area-ft' | 'length-inch' | 'none' = secondaryUom === 'SQF'
    ? door ? 'area-inch' : 'area-ft'
    : secondaryUom === 'IN' ? 'length-inch' : 'none';
  return { primaryUom, secondaryUom, dimensionKind };
}

interface SalesUnitItem extends ConfiguredUnitItem {
  conversionRate?: number | null;
  conversionSecondaryQty?: number | null;
  customLengthDefault?: string | null;
  customWidthDefault?: string | null;
  primaryUomPrice?: number | null;
  secondaryUomPrice?: number | null;
  mrp?: number | null;
}

/** Initial conversion and prices used by the Sales item selector. */
export function getSalesItemUnitDefaults(item: SalesUnitItem, qtyDecimals = 2, rateDecimals = 2) {
  const units = getConfiguredItemUnits(item);
  const primaryPrice = Number(item.primaryUomPrice) || 0;
  const rawPrice = primaryPrice || Number(item.mrp) || 0;
  const roundQty = (value: number) => Number(value.toFixed(qtyDecimals));
  const roundRate = (value: number) => Number(value.toFixed(rateDecimals));
  if (/\bscrews?\b/i.test(item.name || '') && ['PCS', 'NOS', 'DOZ'].includes(units.primaryUom)) {
    const secondaryUom = units.primaryUom === 'DOZ' ? 'PCS' : 'DOZ';
    const factor = units.primaryUom === 'DOZ' ? 12 : 1 / 12;
    const secondaryPrice = units.secondaryUom === secondaryUom ? Number(item.secondaryUomPrice) || 0 : 0;
    const unitPrice = secondaryPrice > 0 ? roundRate(factor * secondaryPrice) : rawPrice;
    return { ...units, secondaryUom, dimUnit: 'ft' as const, length: 0, width: 0,
      sqftPerUnit: factor, ratePerSqft: secondaryPrice || (factor > 0 ? roundRate(unitPrice / factor) : 0), unitPrice };
  }
  if (!units.secondaryUom) return { ...units, dimUnit: 'ft' as const, length: 0, width: 0, sqftPerUnit: 0, ratePerSqft: 0, unitPrice: rawPrice };

  const primaryQuantity = Number(item.conversionRate) > 0 ? Number(item.conversionRate) : 1;
  const secondaryQuantity = Number(item.conversionSecondaryQty) > 0 ? Number(item.conversionSecondaryQty) : 1;
  let factor = getSecondaryPerPrimary(units.primaryUom, units.secondaryUom, primaryQuantity, secondaryQuantity);
  let length = 0;
  let width = 0;
  let dimUnit: 'ft' | 'inch' = 'ft';
  const customLength = parseFloat(item.customLengthDefault || '') || 0;
  const customWidth = parseFloat(item.customWidthDefault || '') || 0;
  const dimensions = item.name?.match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
  if (units.dimensionKind === 'length-inch') {
    dimUnit = 'inch';
    const size = item.name?.match(/\b(1[02468]|2[02468]|3[026]|4[0])(?:\s*(?:''|″|"|in|inch))?\b/i) || item.name?.match(/(\d+(?:\.\d+)?)\s*(?:''|″|"|in|inch)/i);
    length = size ? Number(size[1]) : customLength > 0 ? customLength : secondaryQuantity;
    factor = length > 0 ? length : 16;
  } else if (units.dimensionKind === 'area-inch') {
    dimUnit = 'inch';
    length = dimensions ? Number(dimensions[1]) : customLength > 10 ? customLength : 80;
    width = dimensions ? Number(dimensions[2]) : customWidth > 5 ? customWidth : 32;
    factor = roundQty(length * width / 144);
  } else if (units.dimensionKind === 'area-ft') {
    length = dimensions ? Number(dimensions[1]) : customLength || 8;
    width = dimensions ? Number(dimensions[2]) : customWidth || 4;
    const area = roundQty(length * width);
    factor = area > 1 ? area : factor > 1 ? factor : 32;
  }
  const secondaryPrice = Number(item.secondaryUomPrice) || 0;
  let unitPrice = rawPrice;
  let ratePerSqft = factor > 0 ? roundRate(unitPrice / factor) : unitPrice;
  if (secondaryPrice > 0) {
    ratePerSqft = secondaryPrice;
    unitPrice = roundRate(factor * secondaryPrice);
  } else if (!primaryPrice && rawPrice > 0 &&
      ((units.dimensionKind === 'length-inch' && rawPrice <= 80) || (units.secondaryUom === 'SQF' && factor > 1 && rawPrice <= 350))) {
    ratePerSqft = rawPrice;
    unitPrice = roundRate(factor * rawPrice);
  }
  return { ...units, dimUnit, length, width, sqftPerUnit: factor, ratePerSqft, unitPrice };
}

interface DraftUnitLine {
  itemId?: string; secondaryUom?: string; uom?: string; length?: number; width?: number;
  sqftPerUnit?: number; totalSqft?: number; ratePerSqft?: number; conversionNote?: string;
  quantity?: number | string; unitPrice?: number; priceOfQuantity?: number; total?: number;
  discountType?: string; discountValue?: number; discountAmount?: number; gstRate?: number;
}

/** Correct derived count quantities without changing historical prices, discounts, or totals. */
export function reconcileCountUnitQuantity<T extends DraftUnitLine>(line: T, qtyDecimals = 2): T {
  const factor = getFixedUnitFactor(line.uom || '', line.secondaryUom || '');
  if (factor === undefined) return line;
  return { ...line, sqftPerUnit: factor, totalSqft: roundConvertedQuantity((Number(line.quantity) || 0) * factor, qtyDecimals),
    conversionNote: getUnitConversionLabel(line.uom!, line.secondaryUom!, factor, qtyDecimals) };
}

/** Repair prematurely rounded count conversions only in the user's unsaved draft. */
export function reconcileCountUnitDraftLine<T extends DraftUnitLine>(line: T, qtyDecimals = 2, rateDecimals = 2): T {
  const factor = getFixedUnitFactor(line.uom || '', line.secondaryUom || '');
  if (factor === undefined) return line;
  const quantity = Number(line.quantity) || 0;
  const secondaryPrice = Number(line.ratePerSqft) || 0;
  const unitPrice = secondaryPrice > 0 ? roundConvertedQuantity(factor * secondaryPrice, rateDecimals) : Number(line.unitPrice) || 0;
  const priceOfQuantity = getConvertedLineAmount(quantity, unitPrice, line.uom!, line.secondaryUom!, secondaryPrice, rateDecimals);
  const discountValue = Number(line.discountValue) || 0;
  const discountAmount = line.discountType === 'percentage' ? roundConvertedQuantity(priceOfQuantity * discountValue / 100, rateDecimals) : discountValue;
  const base = Math.max(0, priceOfQuantity - discountAmount);
  const total = roundConvertedQuantity(base * (1 + (Number(line.gstRate) || 0) / 100), rateDecimals);
  return { ...reconcileCountUnitQuantity(line, qtyDecimals),
    unitPrice, priceOfQuantity, discountAmount, total, conversionNote: getUnitConversionLabel(line.uom!, line.secondaryUom!, factor, qtyDecimals) };
}

/** Clear the old name-inferred conversion in an unsaved draft, preserving its entered price and totals. */
export function reconcilePrimaryOnlyDraftLine<T extends DraftUnitLine>(line: T, item?: ConfiguredUnitItem): T {
  if (!item || !line.secondaryUom || getConfiguredItemUnits(item).secondaryUom) return line;
  if (/\bscrews?\b/i.test(item.name || '') && getFixedUnitFactor(line.uom || '', line.secondaryUom) !== undefined) return line;
  return { ...line, uom: getConfiguredItemUnits(item).primaryUom, secondaryUom: '', length: 0, width: 0,
    sqftPerUnit: 0, totalSqft: 0, ratePerSqft: 0, conversionNote: undefined };
}
