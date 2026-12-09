'use client';

import { useEffect, useState } from 'react';
import type { CatalogItem } from '@/lib/catalogItem';
import { getShortUom } from '@/lib/units';

interface Unit {
  id: string;
  name: string;
  uqc: string;
}

interface Group {
  id: string;
  name: string;
}

const inputClass = 'mt-1 block w-full min-w-0 rounded border border-zinc-300 bg-white px-2 py-1.5 font-normal text-zinc-900 focus:border-purple-600 focus:outline-none';

export default function ChallanQuickItemForm({ name, unit, hsn, onChoose, onCancel }: {
  name: string;
  unit: string;
  hsn: string;
  onChoose: (item: CatalogItem) => void;
  onCancel: () => void;
}) {
  const [itemName, setItemName] = useState(name.trim());
  const [units, setUnits] = useState<Unit[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupId, setGroupId] = useState('');
  const [primaryId, setPrimaryId] = useState('');
  const [secondaryId, setSecondaryId] = useState('');
  const [conversion, setConversion] = useState('');
  const [hsnCode, setHsnCode] = useState(hsn);
  const [price, setPrice] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [matches, setMatches] = useState<CatalogItem[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: 'no-store' } as const;
    Promise.all([fetch('/api/units', options), fetch('/api/item-groups', options)])
      .then(async ([unitResponse, groupResponse]) => {
        if (!unitResponse.ok || !groupResponse.ok) throw new Error('Could not load units and item groups.');
        const [unitList, groupList]: [Unit[], Group[]] = await Promise.all([unitResponse.json(), groupResponse.json()]);
        if (controller.signal.aborted) return;
        setUnits(unitList);
        setGroups(groupList);
        setPrimaryId(unitList.find((entry) => getShortUom(entry.uqc) === unit)?.id || '');
        setGroupId(groupList.find((entry) => entry.name === 'Default Group')?.id || (groupList.length === 1 ? groupList[0].id : ''));
        if (!unitList.length || !groupList.length) setLoadError('Add a unit and an item group in Item Master first.');
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('Could not load units and item groups. Close this form and try again.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [unit]);

  const primary = units.find((entry) => entry.id === primaryId);
  const secondary = units.find((entry) => entry.id === secondaryId);
  const saveItem = async () => {
    if (loading || loadError || saving) return;
    setError('');
    setMatches([]);
    if (!itemName.trim() || !primary || !groupId) {
      setError('Enter the item name, group, and primary unit.');
      return;
    }
    const factor = Number(conversion);
    if (secondary && (!Number.isFinite(factor) || factor <= 0)) {
      setError('Enter how many secondary units make up one primary unit.');
      return;
    }
    const sellingPrice = Number(price);
    if (price.trim() && (!Number.isFinite(sellingPrice) || sellingPrice < 0)) {
      setError('Enter a selling price of zero or more.');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preventDuplicate: true,
          name: itemName.trim(),
          groupId,
          primaryUomId: primary.id,
          secondaryUom: secondary ? `${secondary.uqc}-${secondary.name}` : null,
          conversionRate: 1,
          conversionSecondaryQty: secondary ? factor : 1,
          hsnCode: hsnCode.trim() || null,
          primaryUomPrice: sellingPrice,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409 && Array.isArray(data.matches)) setMatches(data.matches);
        throw new Error(data.error || 'Could not create the item.');
      }
      onChoose(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not create the item.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <fieldset disabled={saving} className="mt-2 min-w-0 space-y-2 rounded border border-purple-200 bg-purple-50/70 p-2.5 text-xs">
      <legend className="px-1 font-bold text-purple-900">Add to Item Master</legend>
      {loading ? <p role="status">Loading units and item groups…</p> : loadError ? <p role="alert" className="text-red-700">{loadError}</p> : (
        <>
          <label className="block font-semibold">
            Item name
            <input className={inputClass} value={itemName} onChange={(event) => setItemName(event.target.value)} aria-required="true" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="min-w-0 font-semibold">
              Item group
              <select className={inputClass} value={groupId} onChange={(event) => setGroupId(event.target.value)} aria-required="true">
                <option value="">Select group</option>
                {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
            </label>
            <label className="min-w-0 font-semibold">
              Primary unit
              <select className={inputClass} value={primaryId} onChange={(event) => {
                const next = event.target.value;
                setPrimaryId(next);
                const nextUnit = units.find((entry) => entry.id === next);
                if (nextUnit?.uqc === secondary?.uqc) setSecondaryId('');
              }} aria-required="true">
                <option value="">Select unit</option>
                {units.map((entry) => <option key={entry.id} value={entry.id}>{entry.uqc} · {entry.name}</option>)}
              </select>
            </label>
            <label className="min-w-0 font-semibold">
              Secondary unit
              <select className={inputClass} value={secondaryId} onChange={(event) => setSecondaryId(event.target.value)}>
                <option value="">None</option>
                {units.filter((entry) => entry.id !== primaryId && entry.uqc !== primary?.uqc).map((entry) => (
                  <option key={entry.id} value={entry.id}>{entry.uqc} · {entry.name}</option>
                ))}
              </select>
            </label>
            {secondary && (
              <label className="min-w-0 font-semibold">
                {secondary.uqc} per {primary?.uqc || 'primary unit'}
                <input className={inputClass} type="number" inputMode="decimal" min="0" step="any" value={conversion} onChange={(event) => setConversion(event.target.value)} aria-required="true" />
              </label>
            )}
          </div>
          <details className="rounded border border-purple-200 bg-white p-2">
            <summary className="cursor-pointer font-semibold text-purple-900">Billing details (optional)</summary>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="min-w-0 font-semibold">
                HSN/SAC
                <input className={inputClass} inputMode="numeric" value={hsnCode} onChange={(event) => setHsnCode(event.target.value)} />
              </label>
              <label className="min-w-0 font-semibold">
                Selling price per {primary?.uqc || 'primary unit'}
                <input className={inputClass} type="number" inputMode="decimal" min="0" step="any" value={price} onChange={(event) => setPrice(event.target.value)} />
              </label>
            </div>
          </details>
        </>
      )}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {matches.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {matches.map((match) => (
            <button key={match.id} type="button" onClick={() => onChoose(match)} className="rounded border border-purple-200 bg-white px-2 py-1.5 font-semibold text-purple-900">
              Use {match.name}{match.group ? ` · ${match.group.name}` : ''}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded border border-zinc-300 bg-white px-2.5 py-1.5 font-semibold text-zinc-700">Cancel</button>
        <button type="button" onClick={saveItem} disabled={loading || Boolean(loadError)} className="rounded bg-[#420f48] px-2.5 py-1.5 font-semibold text-white hover:bg-[#52135a] disabled:opacity-50">
          {saving ? 'Adding…' : 'Add item'}
        </button>
      </div>
    </fieldset>
  );
}
