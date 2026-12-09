export interface CatalogItem {
  id: string;
  name: string;
  hsnCode?: string | null;
  secondaryUom?: string | null;
  conversionRate?: number | null;
  conversionSecondaryQty?: number | null;
  group?: { name: string } | null;
  primaryUom?: { uqc?: string | null; name: string } | null;
}

export function normalizeCatalogItemName(name: string): string {
  return name.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

/** Filter the complete typed query, with exact and prefix matches first. */
export function searchCatalogItems<T extends { id: string; name: string }>(catalog: readonly T[], query: string, limit = 50): T[] {
  const term = normalizeCatalogItemName(query);
  return catalog
    .map(item => ({ item, name: normalizeCatalogItemName(item.name) }))
    .filter(({ name }) => name.includes(term))
    .sort((a, b) => Number(b.name === term) - Number(a.name === term) ||
      Number(b.name.startsWith(term)) - Number(a.name.startsWith(term)) ||
      a.item.name.localeCompare(b.item.name, undefined, { numeric: true }))
    .slice(0, Math.max(0, limit))
    .map(({ item }) => item);
}
