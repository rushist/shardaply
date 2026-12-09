import type { CatalogItem } from './catalogItem';
import { getCatalogDimensionDefaults } from './catalogDimensionDefaults';
import { getConvertedLineAmount, getSecondaryPerPrimary, getUnitConversionLabel, roundConvertedQuantity } from './unitConversions';

interface PurchaseUnitItem extends CatalogItem {
  purchasePrice?: number | null;
  purchaseSecondaryPrice?: number | null;
  customLengthDefault?: string | null;
  customWidthDefault?: string | null;
}

/** Fresh purchase selection defaults; saved purchase rows are never rewritten during hydration. */
export function getPurchaseItemUnitDefaults(item: PurchaseUnitItem, quantity: number) {
  const dimensions = getCatalogDimensionDefaults(item);
  const { primaryUom, secondaryUom, dimensionKind, dimUnit, length, width } = dimensions;
  let factor = secondaryUom ? getSecondaryPerPrimary(primaryUom, secondaryUom, item.conversionRate, item.conversionSecondaryQty) : 0;
  if (dimensionKind === 'area-inch' || dimensionKind === 'area-ft') factor = roundConvertedQuantity(length * width / (dimUnit === 'inch' ? 144 : 1), 2);
  else if (dimensionKind === 'length-inch') factor = length;
  let ratePerSecondary = secondaryUom ? Number(item.purchaseSecondaryPrice) || 0 : 0;
  let unitPrice = Number(item.purchasePrice) || 0;
  if (ratePerSecondary > 0 && unitPrice === 0) unitPrice = roundConvertedQuantity(factor * ratePerSecondary, 2);
  else if (unitPrice > 0 && ratePerSecondary === 0) ratePerSecondary = factor > 0 ? roundConvertedQuantity(unitPrice / factor, 2) : 0;
  const conversionNote = dimensionKind === 'area-inch'
    ? `1 ${primaryUom} (${length}″×${width}″ ÷ 144) = ${factor.toFixed(2)} ${secondaryUom}`
    : secondaryUom ? getUnitConversionLabel(primaryUom, secondaryUom, factor, 2) : '';
  return { uom: primaryUom, secondaryUom, dimUnit, length, width, sqftPerUnit: factor,
    totalSqft: roundConvertedQuantity(quantity * factor, 2), ratePerSqft: ratePerSecondary, unitPrice,
    priceOfQuantity: getConvertedLineAmount(quantity, unitPrice, primaryUom, secondaryUom, ratePerSecondary, 2), conversionNote };
}
