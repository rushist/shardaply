import { getShortUom } from './units';

/** Count units have fixed physical ratios, independent of display decimal places. */
export function getFixedUnitFactor(primary: string, secondary: string): number | undefined {
  const from = getShortUom(primary);
  const to = getShortUom(secondary);
  if (['PCS', 'NOS'].includes(from) && to === 'DOZ') return 1 / 12;
  if (from === 'DOZ' && ['PCS', 'NOS'].includes(to)) return 12;
  return undefined;
}

export function getSecondaryPerPrimary(primary: string, secondary: string, primaryQuantity?: number | null, secondaryQuantity?: number | null) {
  const fixed = getFixedUnitFactor(primary, secondary);
  if (fixed !== undefined) return fixed;
  const primaryQty = Number(primaryQuantity) > 0 ? Number(primaryQuantity) : 1;
  const secondaryQty = Number(secondaryQuantity) > 0 ? Number(secondaryQuantity) : 1;
  return secondaryQty / primaryQty;
}

export function roundConvertedQuantity(value: number, decimals: number) { return Number(value.toFixed(decimals)); }

export function getUnitConversionLabel(primary: string, secondary: string, factor: number, decimals = 2) {
  const from = getShortUom(primary);
  const to = getShortUom(secondary);
  if (['PCS', 'NOS'].includes(from) && to === 'DOZ') return `12 ${from} = 1 DOZ`;
  if (from === 'DOZ' && ['PCS', 'NOS'].includes(to)) return `1 DOZ = 12 ${to}`;
  return `1 ${from} = ${roundConvertedQuantity(factor, factor > 0 && factor < 1 ? Math.max(decimals, 6) : decimals)} ${to}`;
}

/** A dozen-quoted total uses its exact count, avoiding 36 × rounded ₹0.83 = ₹29.88. */
export function getConvertedLineAmount(quantity: number, primaryPrice: number, primary: string, secondary: string, secondaryPrice: number, decimals = 2) {
  const fixed = getFixedUnitFactor(primary, secondary);
  const amount = fixed !== undefined && secondaryPrice > 0 ? quantity * fixed * secondaryPrice : quantity * primaryPrice;
  return roundConvertedQuantity(amount, decimals);
}
