import { getFixedUnitFactor, getSecondaryPerPrimary } from './unitConversions';

/** Store fixed count conversions as whole-number ratios rather than a rounded reciprocal. */
export function getItemMasterConversion(primary: string, secondary: string, primaryQuantity = 1, secondaryQuantity = 1) {
  const fixed = getFixedUnitFactor(primary, secondary);
  const primaryQty = fixed !== undefined ? fixed < 1 ? 1 / fixed : 1 : primaryQuantity > 0 ? primaryQuantity : 1;
  const secondaryQty = fixed !== undefined ? fixed < 1 ? 1 : fixed : secondaryQuantity > 0 ? secondaryQuantity : 1;
  return { primaryQuantity: primaryQty, secondaryQuantity: secondaryQty,
    factor: getSecondaryPerPrimary(primary, secondary, primaryQty, secondaryQty), fixed: fixed !== undefined };
}
