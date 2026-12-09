import type { CatalogItem } from './catalogItem';
import { getConfiguredItemUnits } from './itemUnits';

interface DimensionItem extends CatalogItem {
  customLengthDefault?: string | number | null;
  customWidthDefault?: string | number | null;
}

/** Names supply sizes only after the catalog has explicitly enabled that measured unit. */
export function getCatalogDimensionDefaults(item: DimensionItem) {
  const units = getConfiguredItemUnits(item);
  const dimensions = item.name.match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
  const configuredLength = parseFloat(String(item.customLengthDefault || '')) || 0;
  const configuredWidth = parseFloat(String(item.customWidthDefault || '')) || 0;
  let length = 0;
  let width = 0;
  const dimUnit: 'ft' | 'inch' = units.dimensionKind === 'area-inch' || units.dimensionKind === 'length-inch' ? 'inch' : 'ft';
  if (units.dimensionKind === 'area-inch' || units.dimensionKind === 'area-ft') {
    length = dimensions ? Number(dimensions[1]) : configuredLength > 0 ? configuredLength : dimUnit === 'inch' ? 80 : 8;
    width = dimensions ? Number(dimensions[2]) : configuredWidth > 0 ? configuredWidth : dimUnit === 'inch' ? 32 : 4;
  } else if (units.dimensionKind === 'length-inch') {
    const size = item.name.match(/\b(1[02468]|2[02468]|3[026]|4[0])(?:\s*(?:''|″|"|in|inch))?\b/i) ||
      item.name.match(/(\d+(?:\.\d+)?)\s*(?:''|″|"|in|inch)/i);
    const ratio = Number(item.conversionSecondaryQty) / (Number(item.conversionRate) || 1);
    length = size ? Number(size[1]) : configuredLength > 0 ? configuredLength : ratio > 0 ? ratio : 16;
  }
  return { ...units, hasDimensions: units.dimensionKind !== 'none', dimUnit, length, width };
}
