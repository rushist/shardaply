// Convert any UOM string (e.g. "PCS-PIECES", "SQF-SQUARE FEET", "BTL-BOTTLES", "PIECES") to its shortform UQC
export const getShortUom = (uom?: string | null): string => {
  if (!uom || !uom.trim()) return '';
  const raw = uom.trim().toUpperCase();
  if (raw.includes('-')) {
    return raw.split('-')[0].trim();
  }
  const map: Record<string, string> = {
    PIECES: 'PCS',
    'SQUARE FEET': 'SQF',
    INCHES: 'IN',
    INCH: 'IN',
    BOTTLES: 'BTL',
    BOXES: 'BOX',
    BAGS: 'BAG',
    BUNDLES: 'BDL',
    CANS: 'CAN',
    CARTONS: 'CTN',
    DOZENS: 'DOZ',
    GRAMMES: 'GMS',
    KILOGRAMS: 'KGS',
    LITRE: 'LET',
    LITRES: 'LTR',
    METERS: 'MTR',
    NUMBERS: 'NOS',
    PACKS: 'PAC',
    PAIRS: 'PRS',
    ROLLS: 'ROL',
    SETS: 'SET',
    'SQUARE METERS': 'SQM',
    TONNES: 'TON',
  };
  return map[raw] || raw;
};
