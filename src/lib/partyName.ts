export function partyNameKey(name: unknown) {
  return typeof name === 'string' ? name.trim().toLowerCase() : '';
}

export function formatPartyName(name: string) {
  return name.toUpperCase();
}

export function matchingPartyNames(rows: { partyName: string }[], name: string) {
  const key = partyNameKey(name);
  return rows.filter((row) => partyNameKey(row.partyName) === key).map((row) => row.partyName);
}
