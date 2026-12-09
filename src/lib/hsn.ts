export interface HsnItem {
  code: string;
  category: string;
  description: string;
  gstRate: number;
}

export const COMMON_HSN_CODES: HsnItem[] = [
  {
    code: '4412',
    category: 'Plywood & Blockboard',
    description: 'Plywood, veneered panels & similar laminated wood (Commercial, Marine, Shuttering)',
    gstRate: 18,
  },
  {
    code: '4418',
    category: 'Doors & Joinery',
    description: "Builders' joinery and carpentry of wood, flush doors, panel doors, wooden frames",
    gstRate: 18,
  },
  {
    code: '8302',
    category: 'Hardware & Fittings',
    description: 'Base metal mountings, fittings, hinges, handles, door closers and drawer channels',
    gstRate: 18,
  },
  {
    code: '8301',
    category: 'Locks & Keys',
    description: 'Base metal locks, padlocks and keys',
    gstRate: 18,
  },
  {
    code: '7317',
    category: 'Nails & Tacks',
    description: 'Nails, tacks and similar articles of iron or steel',
    gstRate: 18,
  },
  {
    code: '7318',
    category: 'Screws & Fasteners',
    description: 'Screws, bolts, nuts, coach screws, rivets and washers of iron or steel',
    gstRate: 18,
  },
  {
    code: '3506',
    category: 'Adhesives & Glues',
    description: 'Prepared glues and adhesives (Fevicol, synthetic resin, contact adhesive)',
    gstRate: 18,
  },
  {
    code: '3920',
    category: 'Non-cellular Plastic Sheets',
    description: 'Non-cellular plastic sheets, film and strip without reinforcement, lamination or backing',
    gstRate: 18,
  },
  {
    code: '3925',
    category: 'Plastic Builders’ Ware',
    description: 'Plastic doors, windows, frames and other builders’ ware',
    gstRate: 18,
  },
  {
    code: '6805',
    category: 'Coated Abrasives',
    description: 'Abrasive grains or powder on paper, textile or other backing',
    gstRate: 18,
  },
  {
    code: '4408',
    category: 'Veneers',
    description: 'Sheets for veneering, decorative veneers, for plywood or other similar wood',
    gstRate: 18,
  },
  {
    code: '4411',
    category: 'MDF & Fibreboard',
    description: 'Fibreboard of wood or other ligneous materials (MDF, HDF, Hardboard)',
    gstRate: 18,
  },
  {
    code: '4410',
    category: 'Particle Board',
    description: 'Particle board, oriented strand board (OSB) and similar board of wood',
    gstRate: 18,
  },
  {
    code: '9987',
    category: 'Maintenance & Service',
    description: 'Maintenance, repair and installation services (SAC code)',
    gstRate: 18,
  },
];

export function getDefaultHsnCode(itemName?: string | null): string {
  const name = (itemName || '').toLowerCase();

  if (/\b(?:fevicol|fevikwik|bulbond\s+lc)\b/.test(name) || name.trim() === 'relam') return '3506';
  if (/\b(?:frp|pvc|upvc|plastic)\s+doors?\b/.test(name)) return '3925';
  if (/\b(?:wooden|wood|flush)\s+doors?\b/.test(name)) return '4418';
  if (/\b(?:mdf|hdf|fibreboard|fiberboard|hardboard)\b/.test(name)) return '4411';
  if (/\b(?:particle\s*board|osb)\b/.test(name)) return '4410';
  if (/\b(?:plywood|ply|block\s*board)\b/.test(name)) return '4412';
  if (/\b(?:sanding|grinder)\s+paper\b/.test(name)) return '6805';
  if (/\b(?:stainless|steel|iron)\b/.test(name) && /\bnails?\b/.test(name)) return '7317';
  if (/\b(?:stainless|steel|iron)\b/.test(name) && /\b(?:screws?|bolts?|nuts?|washers?)\b/.test(name)) return '7318';
  if (/\beuropa\s+locks?\b/.test(name)) return '8301';
  if (/\b(?:metal|steel|brass)\b/.test(name) && /\b(?:hinges?|drawer\s+(?:slides?|channels?)|door\s+closers?)\b/.test(name)) return '8302';
  if (/\b(?:wood|decorative)\s+veneers?\b/.test(name)) return '4408';
  if (/\b(?:prepared\s+glue|prepared\s+adhesive|contact\s+adhesive)\b/.test(name) && !/\btapes?\b/.test(name)) return '3506';
  return '';
}

/**
 * Returns formatted item name for printed documents (e.g. Tax Invoices, Delivery Challans, Estimates).
 * If the item has secondary UOM dimensions (e.g. 8x4 sqft for plywood or 78x30 for doors),
 * it appends the dimensions to the item name (e.g. "Ply 18mm 8x4"), avoiding duplicate dimensions if already present.
 */
export function getPrintedItemName(line: {
  itemName?: string | null;
  length?: number | string | null;
  width?: number | string | null;
  dimUnit?: string | null;
  secondaryUom?: string | null;
  hasDimensions?: boolean;
  conversionNote?: string | null;
  [key: string]: any;
}): string {
  const baseName = (line?.itemName || '').trim();
  if (!baseName) return '—';
  if (line.hasDimensions === false || (line.hasDimensions !== true && line.secondaryUom !== undefined && !line.secondaryUom?.trim())) return baseName;

  let len = Number(line?.length) || 0;
  let wid = Number(line?.width) || 0;

  // If length & width are not directly numeric, try parsing from conversionNote (e.g. "1 PCS (8x4) = 32 SQF")
  if ((len <= 0 || wid <= 0) && line?.conversionNote) {
    const match = line.conversionNote.match(/(\d+(?:\.\d+)?)\s*[xX×″"]\s*(\d+(?:\.\d+)?)/);
    if (match) {
      len = parseFloat(match[1]);
      wid = parseFloat(match[2]);
    }
  }

  if (len > 0 && wid > 0) {
    const lenStr = len.toString();
    const widStr = wid.toString();
    const dimStr = `${lenStr}x${widStr}`;

    // Regex to avoid duplicating if the item name already ends with or includes this dimension (e.g. "Ply 18mm 8x4" or "8 X 4")
    const regex = new RegExp(`(^|\\s|[(_-])${lenStr}\\s*[xX×]\\s*${widStr}(\\s|[-_)]|$)`, 'i');
    if (!regex.test(baseName)) {
      return `${baseName} ${dimStr}`;
    }
    return baseName;
  }

  // Single dimension for channels / items measured in inches
  if (
    len > 0 &&
    (wid <= 0 || !wid) &&
    (line?.secondaryUom === 'IN' ||
      line?.secondaryUom === 'INCHES' ||
      baseName.toLowerCase().includes('channel'))
  ) {
    const lenStr = len.toString();
    const regex = new RegExp(`(^|\\s|[(_-])${lenStr}(″|''|"|\\s*in|\\s*inch)?(\\s|[-_)]|$)`, 'i');
    if (!regex.test(baseName)) {
      return `${baseName} ${lenStr}″`;
    }
    return baseName;
  }

  return baseName;
}

