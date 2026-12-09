import { getShortUom } from './units';

interface SalesQuantityLine {
  itemName?: string | null;
  uom?: string | null;
  secondaryUom?: string | null;
  quantity?: number | string | null;
  quantityUom?: string | null;
  unitPrice?: number | string | null;
  ratePerSqft?: number | string | null;
}

export type SalesQuantityUom = 'KG' | 'GMS' | 'PCS' | 'DOZ';

function isKilogramUnit(unit?: string | null) {
  return ['KG', 'KGS', 'KILOGRAM', 'KILOGRAMS'].includes(getShortUom(unit));
}
function isPieceUnit(unit?: string | null) {
  return ['PCS', 'NOS'].includes(getShortUom(unit));
}

export function isNailWeightLine(line: SalesQuantityLine) {
  return /\bnails?\b/i.test(line.itemName || '') && isKilogramUnit(line.uom);
}

export function isScrewCountLine(line: SalesQuantityLine) {
  return /\bscrews?\b/i.test(line.itemName || '') && (isPieceUnit(line.uom) || getShortUom(line.uom) === 'DOZ');
}

export function getSalesQuantityOptions(line: SalesQuantityLine): SalesQuantityUom[] {
  if (isNailWeightLine(line)) return ['KG', 'GMS'];
  if (isScrewCountLine(line)) return ['PCS', 'DOZ'];
  return [];
}

function quantityUnit(line: SalesQuantityLine) {
  const options = getSalesQuantityOptions(line);
  const selected = getShortUom(line.quantityUom) as SalesQuantityUom;
  if (options.includes(selected)) return selected;
  if (isNailWeightLine(line)) return 'KG';
  if (isScrewCountLine(line)) return getShortUom(line.uom) === 'DOZ' ? 'DOZ' : 'PCS';
  return line.uom || 'PCS';
}

function primaryUnitsPerInputUnit(line: SalesQuantityLine) {
  const unit = quantityUnit(line);
  if (isNailWeightLine(line)) return unit === 'GMS' ? 1 / 1000 : 1;
  if (isScrewCountLine(line)) {
    if (getShortUom(line.uom) === 'DOZ') return unit === 'PCS' ? 1 / 12 : 1;
    return unit === 'DOZ' ? 12 : 1;
  }
  return 1;
}

/** Dot shorthand always denotes kilograms: "1 .." = 1 + 2 × 0.25 kg. */
export function parseNailDotQuantity(input: string | number) {
  if (typeof input !== 'string') return null;
  const match = input.match(/^\s*(\d+)?\s*((?:\.\s*)+)$/);
  if (!match) return null;
  const kilograms = Number(match[1] || 0) + (match[2].match(/\./g)?.length || 0) / 4;
  return Number.isFinite(kilograms) ? kilograms : null;
}

/** Store primary units; quantityUom records only the user's display/entry choice. */
export function getSalesQuantityDisplay(line: SalesQuantityLine) {
  const uom = quantityUnit(line);
  if (!getSalesQuantityOptions(line).length) return { quantity: line.quantity ?? '', uom };
  if (line.quantity === '' || line.quantity === undefined || line.quantity === null) return { quantity: '', uom };
  const quantity = Number(line.quantity);
  return { quantity: Number.isFinite(quantity) ? Number((quantity / primaryUnitsPerInputUnit(line)).toFixed(9)) : String(line.quantity), uom };
}

/** Preserve blank and unfinished math input until the normal input-commit handler evaluates it. */
export function salesQuantityToPrimary(line: SalesQuantityLine, input: string | number) {
  if (!getSalesQuantityOptions(line).length || input === '') return input;
  if (isNailWeightLine(line)) {
    const dots = parseNailDotQuantity(input);
    if (dots !== null) return dots;
  }
  const quantity = Number(input);
  const factor = primaryUnitsPerInputUnit(line);
  return Number.isFinite(quantity) ? factor < 1 ? quantity / (1 / factor) : quantity * factor : input;
}

export function getSalesQuantityEquivalent(line: SalesQuantityLine) {
  const options = getSalesQuantityOptions(line);
  if (!options.length || line.quantity === '' || !Number.isFinite(Number(line.quantity))) return '';
  const other = options.find(unit => unit !== quantityUnit(line));
  const display = getSalesQuantityDisplay({ ...line, quantityUom: other });
  return `${Number(display.quantity).toLocaleString('en-IN', { maximumFractionDigits: 6 })} ${display.uom}`;
}

export function getSalesPriceUnitSuffix(line: SalesQuantityLine) {
  if (isNailWeightLine(line)) return 'KG';
  if (isScrewCountLine(line)) return 'DOZ';
  return '';
}

export function getSalesUnitPriceField(line: SalesQuantityLine): 'unitPrice' | 'ratePerSqft' {
  return isScrewCountLine(line) && isPieceUnit(line.uom) ? 'ratePerSqft' : 'unitPrice';
}

/** Quote screws per dozen even when the entered quantity is in pieces. */
export function getSalesUnitPriceDisplay(line: SalesQuantityLine) {
  if (getSalesUnitPriceField(line) === 'ratePerSqft') {
    if (getShortUom(line.secondaryUom) === 'DOZ' && (line.ratePerSqft === '' || Number(line.ratePerSqft) > 0 ||
        (typeof line.ratePerSqft === 'string' && !Number.isFinite(Number(line.ratePerSqft))))) return line.ratePerSqft!;
    return Number(((Number(line.unitPrice) || 0) * 12).toFixed(9));
  }
  return line.unitPrice ?? 0;
}
