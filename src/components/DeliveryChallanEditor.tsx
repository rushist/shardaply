'use client';

import { formatPartyName, partyNameKey } from '@/lib/partyName';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, Plus, Trash2, Truck } from 'lucide-react';
import CatalogItemInput from '@/components/CatalogItemInput';
import { MobileItemActions, MobileItemSummary, useMobileItemRow } from '@/components/MobileItemRow';
import ChallanQuickItemForm from '@/components/ChallanQuickItemForm';
import { normalizeCatalogItemName, type CatalogItem } from '@/lib/catalogItem';
import { getDefaultHsnCode, COMMON_HSN_CODES } from '@/lib/hsn';
import { skipsChallanDimensions, type ChallanLineItem, type DeliveryChallan } from '@/lib/deliveryChallan';
import { challanDraftKey, newChallanRequestId, readChallanDraft, type ChallanDraft } from '@/lib/challanDraft';
import { getShortUom } from '@/lib/units';
import { getFixedUnitFactor } from '@/lib/unitConversions';
import { getCatalogDimensionDefaults } from '@/lib/catalogDimensionDefaults';

const NO_DIMENSIONS = {
  hasDimensions: false,
  length: 0,
  width: 0,
  totalSqft: 0,
  conversionNote: '',
};

const createEmptyChallanLine = (): ChallanLineItem => ({
  ...NO_DIMENSIONS,
  id: Math.random().toString(),
  itemId: '',
  itemName: '',
  hsnCode: '',
  dimUnit: 'ft',
  quantity: 1,
  uom: 'PCS',
  primaryUom: 'PCS',
  secondaryUom: '',
});

const getTodayIstDate = (): string => {
  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).formatToParts(new Date());
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
    return `${getPart('day')}-${getPart('month')}-${getPart('year')}`;
  } catch {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  }
};

const getIstTimestamp = (): string => {
  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).formatToParts(new Date());
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
    return `${getPart('day')}-${getPart('month')}-${getPart('year')} ${getPart('hour')}:${getPart('minute')}:${getPart('second')} ${(getPart('dayPeriod') || '').toUpperCase()} IST`;
  } catch {
    return new Date().toLocaleString('en-IN') + ' IST';
  }
};

type Party = { id: string; name: string; address?: string | null };
type ChallanDetails = {
  items?: ChallanLineItem[];
  billingAddress?: string;
  shippingAddress?: string;
  invoiceTimestamp?: string;
};

const REGISTER_URL = '/company/delivery-challans';
const STATUSES = ['Dispatched', 'In Transit', 'Delivered', 'Returned'];

function findCatalogItem(catalog: CatalogItem[], name: string, itemId?: string) {
  const linkedItem = itemId ? catalog.find((item) => item.id === itemId) : undefined;
  if (linkedItem) return linkedItem;

  const query = name.trim().toLowerCase();
  const exactMatch = catalog.find((item) => item.name.trim().toLowerCase() === query);
  if (exactMatch) return exactMatch;

  // Allow shorthand such as "Abro" only when it identifies one item.
  const prefix = normalizeCatalogItemName(query);
  if (prefix.length < 3) return undefined;
  const matches = catalog.filter((item) => normalizeCatalogItemName(item.name).startsWith(prefix));
  return matches.length === 1 ? matches[0] : undefined;
}

function getCatalogUnits(item: CatalogItem) {
  const primaryUom = getShortUom(item.primaryUom?.uqc || item.primaryUom?.name) || 'PCS';
  const secondaryUom = getShortUom(item.secondaryUom);
  return { primaryUom, secondaryUom: secondaryUom === primaryUom ? '' : secondaryUom };
}

function getSecondaryFactor(line: ChallanLineItem, item?: CatalogItem) {
  const fixed = getFixedUnitFactor(line.primaryUom || getShortUom(item?.primaryUom?.uqc || item?.primaryUom?.name), line.secondaryUom);
  if (fixed !== undefined) return fixed;
  if (line.secondaryUom === 'SQF' && line.hasDimensions && line.length > 0 && line.width > 0) {
    return line.length * line.width / (line.dimUnit === 'inch' ? 144 : 1);
  }
  if (line.secondaryUom === 'IN' && line.hasDimensions && line.length > 0) {
    return line.dimUnit === 'inch' ? Number(line.length) : Number(line.length) * 12;
  }
  if (line.secondaryPerPrimary && line.secondaryPerPrimary > 0) return line.secondaryPerPrimary;
  const secondaryQty = Number(item?.conversionSecondaryQty);
  const primaryQty = Number(item?.conversionRate) || 1;
  return secondaryQty > 0 && primaryQty > 0 ? secondaryQty / primaryQty : 0;
}

async function readList<T>(url: string, signal: AbortSignal): Promise<T[]> {
  const response = await fetch(url, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Could not load the challan form. Refresh to try again.');
  return response.json();
}

export default function DeliveryChallanEditor({ challanId }: { challanId?: string }) {
  const draftKey = challanDraftKey(challanId);
  const submittingRef = useRef(false);
  const saveControllerRef = useRef<AbortController | null>(null);
  const draftPausedRef = useRef(false);
  const [requestId, setRequestId] = useState('');
  const [draftStatus, setDraftStatus] = useState('');
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [parties, setParties] = useState<Party[]>([]);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [savedChallan, setSavedChallan] = useState<DeliveryChallan | null>(null);
  const [savedDetails, setSavedDetails] = useState<ChallanDetails>({});
  const [challanNumber, setChallanNumber] = useState('');
  const [challanDate, setChallanDate] = useState('');
  const [partyName, setPartyName] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [status, setStatus] = useState('Dispatched');
  const [itemsList, setItemsList] = useState<ChallanLineItem[]>([]);
  const [quickAddLineId, setQuickAddLineId] = useState<string | null>(null);
  const mobileRow = useMobileItemRow(itemsList, quickAddLineId);
  const isEditing = Boolean(challanId);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const query = challanId ? `?id=${encodeURIComponent(challanId)}` : '';

    Promise.all([
      readList<DeliveryChallan>(`/api/delivery-challans${query}`, signal),
      readList<Party>('/api/ledgers', signal),
      readList<CatalogItem>('/api/items', signal),
      challanId ? Promise.resolve(null) : fetch('/api/document-number', { signal }).then(async (response) => {
        if (!response.ok) throw new Error('Could not load the next document number.');
        return response.json() as Promise<{ nextNumber: string }>;
      }),
    ]).then(([records, partyList, catalog, numbering]) => {
      if (signal.aborted) return;
      setParties(partyList);
      setItems(catalog);
      let draft: ChallanDraft | null = null;
      try {
        draft = readChallanDraft(localStorage, draftKey);
      } catch {
        setDraftStatus('Draft saving is unavailable on this device.');
      }
      setRequestId(draft?.requestId || newChallanRequestId());
      const restoreDraft = () => {
        if (!draft) return;
        setChallanDate(draft.challanDate);
        setPartyName(draft.partyName);
        setSelectedPartyId(draft.selectedPartyId);
        setBillingAddress(draft.billingAddress);
        setShippingAddress(draft.shippingAddress);
        setStatus(draft.status);
        setItemsList(draft.items.length ? draft.items : [createEmptyChallanLine()]);
        if (draft.invoiceTimestamp) {
          setSavedDetails((previous) => ({ ...previous, invoiceTimestamp: draft.invoiceTimestamp }));
        }
        if (challanId && draft.updatedAt) {
          const updatedAt = draft.updatedAt;
          setSavedChallan((previous) => previous ? { ...previous, updatedAt } : previous);
        }
        setRestoredDraft(true);
      };

      if (!challanId) {
        setChallanNumber(numbering!.nextNumber);
        setChallanDate(getTodayIstDate());
        setSavedDetails({ invoiceTimestamp: getIstTimestamp() });
        setItemsList([createEmptyChallanLine()]);
        restoreDraft();
        return;
      }

      const record = records[0];
      if (!record) throw new Error('Delivery challan not found.');

      let details: ChallanDetails = {};
      if (record.itemsJson) {
        try {
          details = JSON.parse(record.itemsJson) ?? {};
        } catch {
          throw new Error('The saved challan items could not be read.');
        }
      }

      const savedItems = Array.isArray(details.items) ? details.items : [];
      setSavedChallan(record);
      setSavedDetails(details);
      setChallanNumber(record.challanNumber);
      setChallanDate(record.challanDate);
      setPartyName(record.partyName);
      setSelectedPartyId(partyNameKey(record.partyName) === partyNameKey('Counter Sales')
        ? 'counter'
        : partyList.find((party) => partyNameKey(party.name) === partyNameKey(record.partyName))?.id ?? '');
      setBillingAddress(details.billingAddress ?? '');
      setShippingAddress(details.shippingAddress ?? '');
      setStatus(record.status || 'Dispatched');
      setItemsList(savedItems.length > 0 ? savedItems.map((item, index) => {
        const catalogItem = item.oneOff ? undefined : findCatalogItem(catalog, item.itemName, item.itemId);
        const savedUnit = getShortUom(item.uom);
        const { primaryUom, secondaryUom } = catalogItem
          ? getCatalogUnits(catalogItem)
          : { primaryUom: getShortUom(item.primaryUom) || savedUnit || 'PCS', secondaryUom: getShortUom(item.secondaryUom) };
        const skipDimensions = skipsChallanDimensions(item.itemName) || skipsChallanDimensions(catalogItem?.name);
        return {
          ...createEmptyChallanLine(),
          ...item,
          id: `saved-${index}`,
          itemId: item.oneOff ? '' : catalogItem?.id ?? item.itemId,
          primaryUom,
          secondaryUom: secondaryUom === primaryUom ? '' : secondaryUom,
          uom: !savedUnit ? primaryUom : [primaryUom, secondaryUom].includes(savedUnit) ? savedUnit : '',
          secondaryPerPrimary: secondaryUom === getShortUom(item.secondaryUom) ? item.secondaryPerPrimary : undefined,
          hasDimensions: item.hasDimensions ?? (Number(item.length) > 0 && Number(item.width) > 0),
          totalSqft: Number(item.totalSqft) || 0,
          ...(skipDimensions ? NO_DIMENSIONS : {}),
        };
      }) : [createEmptyChallanLine()]);
      restoreDraft();
    }).catch((error: unknown) => {
      if (!signal.aborted) {
        setLoadError(error instanceof Error ? error.message : 'Could not load the challan form.');
      }
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, [challanId, draftKey]);

  useEffect(() => {
    if (loading || loadError || !requestId || draftPausedRef.current) return;
    const draft: ChallanDraft = {
      version: 1,
      requestId,
      challanDate,
      partyName,
      selectedPartyId,
      billingAddress,
      shippingAddress,
      status,
      items: itemsList,
      updatedAt: savedChallan?.updatedAt,
      invoiceTimestamp: savedDetails.invoiceTimestamp,
      savedAt: new Date().toISOString(),
    };
    queueMicrotask(() => {
      if (draftPausedRef.current) return;
      try {
        localStorage.setItem(draftKey, JSON.stringify(draft));
        setDraftStatus('Draft saved on this device.');
      } catch {
        setDraftStatus('Could not save this draft on your device. Keep this page open.');
      }
    });
  }, [
    loading, loadError, requestId, challanDate, partyName, selectedPartyId,
    billingAddress, shippingAddress, status, itemsList, savedChallan?.updatedAt,
    savedDetails.invoiceTimestamp, draftKey,
  ]);

  useEffect(() => () => saveControllerRef.current?.abort(), []);

  const skipsLineDimensions = (line: ChallanLineItem) =>
    skipsChallanDimensions(line.itemName) || skipsChallanDimensions(items.find((item) => item.id === line.itemId)?.name);

  const updateChallanItem = (id: string, updates: Partial<ChallanLineItem>) => {
    setItemsList((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const merged = { ...it, ...updates };
        if (skipsLineDimensions(merged)) return { ...merged, ...NO_DIMENSIONS };
        const hasDims = merged.hasDimensions ?? Boolean(merged.length && merged.width && Number(merged.length) > 0 && Number(merged.width) > 0);
        const len = Number(merged.length) || 0;
        const wid = Number(merged.width) || 0;
        const qty = Number(merged.quantity) || 0;
        const unit = merged.dimUnit || 'ft';

        const sqftPerUnit = hasDims && len > 0 && wid > 0 ? len * wid / (unit === 'inch' ? 144 : 1) : 0;
        merged.totalSqft = merged.uom === 'SQF' ? qty : Number((sqftPerUnit * qty).toFixed(2));
        if (hasDims && merged.secondaryUom === 'IN' && len > 0) {
          const inches = unit === 'inch' ? len : len * 12;
          merged.totalSqft = 0;
          merged.conversionNote = `1 ${merged.primaryUom} (${len}${unit === 'inch' ? '″' : '′'}) = ${inches} IN`;
        } else if (sqftPerUnit > 0) {
          merged.conversionNote =
            unit === 'inch'
              ? `1 ${merged.primaryUom} (${len}″×${wid}″ ÷ 144) = ${sqftPerUnit.toFixed(2)} SQF`
              : `1 ${merged.primaryUom} (${len}′×${wid}′) = ${sqftPerUnit.toFixed(2)} SQF`;
        } else {
          merged.conversionNote = '';
        }
        return merged;
      })
    );
  };

  const handleItemDescriptionChange = (id: string, value: string, selected?: CatalogItem) => {
    const found = selected ?? findCatalogItem(items, value);

    if (found && itemsList.some((item) => item.id === id && item.itemId === found.id)) {
      updateChallanItem(id, { itemName: value, oneOff: undefined });
    } else if (found) {
      const { primaryUom, secondaryUom, hasDimensions, dimUnit, length, width } = getCatalogDimensionDefaults(found);

      updateChallanItem(id, {
        itemId: found.id,
        oneOff: undefined,
        itemName: value,
        hsnCode: found.hsnCode || getDefaultHsnCode(found.name),
        hasDimensions,
        dimUnit,
        length,
        width,
        uom: primaryUom,
        primaryUom,
        secondaryUom,
        secondaryPerPrimary: undefined,
      });
    } else {
      const dimMatch = value.match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
      const isDoor = value.toLowerCase().includes('door');
      const hasDimensions = Boolean(dimMatch);
      const dimUnit: 'ft' | 'inch' = isDoor ? 'inch' : 'ft';
      const length = dimMatch ? parseFloat(dimMatch[1]) : 0;
      const width = dimMatch ? parseFloat(dimMatch[2]) : 0;

      updateChallanItem(id, {
        itemId: '',
        oneOff: undefined,
        itemName: value,
        hsnCode: getDefaultHsnCode(value),
        hasDimensions,
        dimUnit,
        length,
        width,
        uom: 'PCS',
        primaryUom: 'PCS',
        secondaryUom: '',
        secondaryPerPrimary: undefined,
      });
    }

    // Auto-add next row automatically when selecting or typing in the last row
    setItemsList((prev) => {
      const idx = prev.findIndex((it) => it.id === id);
      const isLastRow = idx === prev.length - 1;
      const hasTrailingEmpty = prev.slice(idx + 1).some((it) => !it.itemName.trim());
      if ((isLastRow || !hasTrailingEmpty) && value.trim()) {
        return [...prev, createEmptyChallanLine()];
      }
      return prev;
    });
  };

  const handleAddLineItem = () => {
    setItemsList((prev) => [...prev, createEmptyChallanLine()]);
  };

  const openNextChallanItem = () => {
    const empty = itemsList.find((item) => !item.itemName.trim());
    const next = empty ?? createEmptyChallanLine();
    if (!empty) setItemsList((prev) => [...prev, next]);
    mobileRow.open(next.id);
    requestAnimationFrame(() => document.getElementById(`challan-item-${next.id}`)?.focus());
  };

  const focusQuantity = (id: string) => {
    document.getElementById(`challan-quantity-${id}`)?.focus();
  };

  const chooseQuickItem = (line: ChallanLineItem, item: CatalogItem) => {
    setItems((previous) => [...previous.filter((entry) => entry.id !== item.id), item].sort((a, b) => a.name.localeCompare(b.name)));
    handleItemDescriptionChange(line.id, item.name, item);
    if (line.hasDimensions) {
      const { hasDimensions, length, width, dimUnit } = line;
      updateChallanItem(line.id, { hasDimensions, length, width, dimUnit });
    }
    setQuickAddLineId(null);
    focusQuantity(line.id);
  };

  const handleRemoveLineItem = (id: string) => {
    if (itemsList.length === 1) return;
    setItemsList((prev) => prev.filter((it) => it.id !== id));
  };

  const handleSelectParty = (ledgerId: string) => {
    setSelectedPartyId(ledgerId);
    if (ledgerId === 'counter') {
      setPartyName('Counter Sales');
      setBillingAddress('Counter / Walk-in');
      setShippingAddress('Counter / Walk-in');
    } else {
      const p = parties.find((l) => l.id === ledgerId);
      if (p) {
        setPartyName(p.name);
        setBillingAddress(p.address || '');
        setShippingAddress(p.address || '');
      }
    }
  };

  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    if (!event.repeat && !submittingRef.current && !quickAddLineId) event.currentTarget.requestSubmit();
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || quickAddLineId) return;

    const validItems = itemsList.filter((item) => item.itemName.trim());
    if (!challanNumber.trim() || !challanDate.trim() || !partyName.trim() || validItems.length === 0) {
      setSaveError('Enter a challan number, date, party name, and at least one item.');
      return;
    }
    if (validItems.some((item) => !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0)) {
      setSaveError('Enter a quantity greater than zero for each item.');
      return;
    }
    if (validItems.some((item) => !item.uom)) {
      setSaveError('Choose a unit for each item.');
      return;
    }

    const savedItems = validItems.map((line) => {
      const useSecondary = line.uom === line.secondaryUom;
      const catalogItem = line.oneOff ? undefined : findCatalogItem(items, line.itemName, line.itemId);
      return {
        ...line,
        quantity: Number(line.quantity),
        quantityUnit: useSecondary ? 'secondary' as const : undefined,
        secondaryPerPrimary: useSecondary ? getSecondaryFactor(line, catalogItem) : undefined,
      };
    });
    const missingConversion = savedItems.find((line) => {
      const factor = line.secondaryPerPrimary ?? 0;
      return line.quantityUnit === 'secondary' && (!Number.isFinite(factor) || factor <= 0);
    });
    if (missingConversion) {
      setSaveError(`Set a conversion in Item Master for ${missingConversion.itemName}, or choose its primary unit.`);
      return;
    }

    setSaveError('');
    submittingRef.current = true;
    setIsSubmitting(true);
    const controller = new AbortController();
    saveControllerRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 45000);
    try {
      const details = {
        ...savedDetails,
        items: savedItems,
        billingAddress: isEditing ? billingAddress : billingAddress || shippingAddress,
        shippingAddress,
        invoiceTimestamp: savedDetails.invoiceTimestamp || getIstTimestamp(),
      };
      const response = await fetch('/api/delivery-challans', {
        method: savedChallan ? 'PATCH' : 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(savedChallan
            ? { id: savedChallan.id, updatedAt: savedChallan.updatedAt }
            : { createOnly: true, requestId, challanNumber: challanNumber.trim() }),
          challanDate: challanDate.trim(),
          partyName: partyName.trim(),
          status,
          itemsJson: JSON.stringify(details),
        }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || 'Could not save the delivery challan.');
      }
      const saved: DeliveryChallan = await response.json();
      if (!saved.id || !saved.updatedAt || !saved.challanNumber) {
        throw new Error('Could not confirm the save. Your draft is kept. Please try again.');
      }
      setSavedChallan(saved);
      setSavedDetails(details);
      setChallanNumber(saved.challanNumber);
      draftPausedRef.current = true;
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // A retained request ID lets a restored draft recover the confirmed save.
      }
      // Start a fresh document so returning to Create cannot restore a cached saving form.
      window.location.replace(REGISTER_URL);
    } catch (error) {
      setSaveError(controller.signal.aborted
        ? 'Saving took too long. Your draft is kept. Try saving again.'
        : error instanceof Error ? error.message : 'Could not save the delivery challan.');
    } finally {
      window.clearTimeout(timeout);
      saveControllerRef.current = null;
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-3 sm:p-6">
      <header className="space-y-2">
        <Link href={REGISTER_URL} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#420f48] hover:underline">
          <ArrowLeft size={15} />
          Delivery Challans
        </Link>
        <h1 className="flex items-center gap-2 text-lg font-bold text-zinc-900 sm:text-xl">
          <Truck size={21} className="shrink-0 text-[#420f48]" />
          {isEditing ? 'Edit Delivery Challan' : 'Create Delivery Challan'}
        </h1>
      </header>
      {loading ? (
        <p className="rounded border border-zinc-200 bg-white p-4 text-sm text-zinc-600" role="status">Loading challan form…</p>
      ) : loadError ? (
        <p className="rounded border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">{loadError}</p>
      ) : (
        <form onSubmit={handleSave} onKeyDown={handleFormKeyDown} aria-busy={isSubmitting} className="rounded-lg border border-zinc-200 bg-white p-3 text-xs shadow-xs sm:p-5">
          <fieldset disabled={isSubmitting} className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
              <p role="status">{restoredDraft ? 'Draft restored. ' : ''}{draftStatus}</p>
              {restoredDraft && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      draftPausedRef.current = true;
                      localStorage.removeItem(draftKey);
                      window.location.reload();
                    } catch {
                      draftPausedRef.current = false;
                      setDraftStatus('Could not discard the saved draft.');
                    }
                  }}
                  className="min-h-9 px-2 font-semibold text-[#420f48] hover:underline"
                >
                  Discard draft
                </button>
              )}
            </div>
            {/* Top Row: Challan Meta */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="challan-number" className="block text-zinc-700 font-semibold mb-1">
                  Challan Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  id="challan-number"
                  required
                  readOnly
                  title="Shared with sales invoices. Assigned when saved."
                  value={challanNumber}
                  onChange={(e) => setChallanNumber(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] font-mono font-medium read-only:bg-zinc-100"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-zinc-700">
                  <label htmlFor="challan-date" className="font-semibold">Challan Date</label>
                  <button
                    type="button"
                    onClick={() => setChallanDate(getTodayIstDate())}
                    className="text-[10px] text-[#420f48] hover:underline"
                  >
                    (Today)
                  </button>
                </div>
                <input
                  type="text"
                  id="challan-date"
                  required
                  value={challanDate}
                  onChange={(e) => setChallanDate(e.target.value)}
                  placeholder="DD-MM-YYYY"
                  className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48]"
                />
              </div>

              <div>
                <label htmlFor="dispatch-status" className="block text-zinc-700 font-semibold mb-1">
                  Dispatch Status
                </label>
                <select
                  id="dispatch-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] cursor-pointer"
                >
                  {!STATUSES.includes(status) && <option value={status}>{status}</option>}
                  {STATUSES.map((option) => <option key={option}>{option}</option>)}
                </select>
              </div>
            </div>

            {/* Second Row: Party and Delivery Site */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="challan-party" className="block text-zinc-700 font-semibold mb-1">
                  Party / Consignee Name <span className="text-red-500">*</span>
                </label>
                <div className="space-y-1.5">
                  <select
                    aria-label="Choose a saved party"
                    value={selectedPartyId}
                    onChange={(e) => handleSelectParty(e.target.value)}
                    className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48] cursor-pointer text-zinc-800"
                  >
                    <option value="">Select Existing Party / Customer...</option>
                    <option value="counter">Counter Sales (Cash / Walk-in)</option>
                    {parties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    id="challan-party"
                    required
                    placeholder="Or enter a party name"
                    value={partyName}
                    onChange={(e) => {
                      const name = formatPartyName(e.target.value);
                      const matchingParty = parties.find((party) => partyNameKey(party.name) === partyNameKey(name));
                      setPartyName(name);
                      setSelectedPartyId(matchingParty?.id || (partyNameKey(name) === partyNameKey('Counter Sales') ? 'counter' : ''));
                    }}
                    className="w-full border border-zinc-300 rounded px-3 py-1.5 focus:outline-none focus:border-[#420f48]"
                  />
                </div>
              </div>

              <div className="grid gap-3">
                <label className="block font-semibold text-zinc-700">
                  Delivery Address
                  <textarea
                    rows={2}
                    value={shippingAddress}
                    onChange={(event) => setShippingAddress(event.target.value)}
                    placeholder="Enter the unloading site or consignee address"
                    className="mt-1 w-full rounded border border-zinc-300 px-3 py-1.5 font-normal focus:border-[#420f48] focus:outline-none"
                  />
                </label>
                <label className="block font-semibold text-zinc-700">
                  Billing Address
                  <textarea
                    rows={2}
                    value={billingAddress}
                    onChange={(event) => setBillingAddress(event.target.value)}
                    className="mt-1 w-full rounded border border-zinc-300 px-3 py-1.5 font-normal focus:border-[#420f48] focus:outline-none"
                  />
                </label>
              </div>
            </div>

            {/* Third Section: Item Lines (Goods Dispatched) */}
            <div className="space-y-2 pt-2 border-t border-zinc-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-zinc-800 text-sm">Dispatched Goods</h2>
                <button
                  type="button"
                  onClick={handleAddLineItem}
                  className="hidden min-h-9 items-center gap-1 px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-[#420f48] border border-purple-200 rounded text-xs font-semibold cursor-pointer transition-colors md:inline-flex"
                >
                  <Plus size={12} />
                  <span>Add Item Row</span>
                </button>
              </div>

              <div className="rounded border border-zinc-200">
                <table className="w-full border-collapse text-left text-xs max-md:block">
                  <thead className="max-md:hidden">
                    <tr className="bg-zinc-100 border-b border-zinc-200 text-zinc-700 font-semibold">
                      <th className="p-2 w-8 text-center">#</th>
                      <th className="p-2">Item Description</th>
                      <th className="p-2 w-24 text-center">HSN/SAC</th>
                      <th className="p-2 w-48 text-center">Dimensions (L × W)</th>
                      <th className="p-2 w-20 text-center">Unit</th>
                      <th className="p-2 w-20 text-center">Quantity</th>
                      <th className="p-2 w-10 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 max-md:block">
                    {itemsList.map((item, idx) => {
                      const state = mobileRow.state(item);
                      const showMore = mobileRow.showMore(item.id);
                      return (
                        <tr
                          key={item.id}
                          tabIndex={-1}
                          data-mobile-item-state={state}
                          data-mobile-item-more={showMore || undefined}
                          className="hover:bg-zinc-50/50 max-md:grid max-md:grid-cols-3 max-md:p-2"
                        >
                          {state === 'closed' && (
                            <MobileItemSummary
                              columns={7}
                              name={item.itemName}
                              detail={`${item.quantity || '—'} ${item.uom || item.primaryUom}`}
                              disabled={Boolean(quickAddLineId)}
                              onClick={() => mobileRow.open(item.id)}
                            />
                          )}
                          <td className="p-2 text-center text-zinc-400 font-medium max-md:hidden">{idx + 1}</td>
                          <td className="p-2 max-md:col-span-3">
                            <span className="mb-1 block font-semibold md:hidden">Item {idx + 1}</span>
                            <CatalogItemInput
                              id={`challan-item-${item.id}`}
                              label={`Item description on line ${idx + 1}`}
                              value={item.itemName}
                              selectedId={item.itemId}
                              catalog={items}
                              readOnly={quickAddLineId === item.id}
                              onChange={(value) => {
                                if (window.matchMedia('(width < 768px)').matches && !item.itemName.trim()) {
                                  mobileRow.open(item.id, showMore);
                                }
                                handleItemDescriptionChange(item.id, value);
                              }}
                              onCommit={(selected, reason) => {
                                if (selected) handleItemDescriptionChange(item.id, selected.name, selected);
                                if (reason === 'enter' || reason === 'click') focusQuantity(item.id);
                              }}
                            />
                            {quickAddLineId === item.id ? (
                              <ChallanQuickItemForm
                                name={item.itemName}
                                unit={item.primaryUom}
                                hsn={item.hsnCode || ''}
                                onChoose={(created) => chooseQuickItem(item, created)}
                                onCancel={() => setQuickAddLineId(null)}
                              />
                            ) : !item.itemId && item.itemName.trim() && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                                <button
                                  type="button"
                                  disabled={Boolean(quickAddLineId) || isSubmitting}
                                  onClick={() => setQuickAddLineId(item.id)}
                                  className="inline-flex min-h-8 items-center gap-1 text-left font-semibold text-purple-800 hover:underline disabled:opacity-50"
                                >
                                  <Plus size={13} aria-hidden="true" />
                                  Add to Item Master
                                </button>
                                {item.oneOff ? (
                                  <span className="text-zinc-500">Challan only</span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isSubmitting}
                                    onClick={() => {
                                      updateChallanItem(item.id, { oneOff: true });
                                      focusQuantity(item.id);
                                    }}
                                    className="min-h-8 text-zinc-600 hover:underline"
                                  >
                                    Use on this challan only
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td data-mobile-item-option className="p-2 max-md:col-span-3 max-md:order-2">
                            <span className="mb-1 block font-semibold md:hidden">HSN/SAC</span>
                            <input
                              type="text"
                              aria-label={`HSN/SAC on line ${idx + 1}`}
                              list="challan-hsn-options"
                              placeholder="HSN/SAC"
                              value={item.hsnCode || ''}
                              onChange={(e) => updateChallanItem(item.id, { hsnCode: e.target.value })}
                              className="w-full border border-zinc-300 rounded px-1.5 py-1 text-center font-mono text-xs focus:outline-none focus:border-[#420f48] bg-white"
                            />
                          </td>
                          <td
                            data-mobile-item-hidden={skipsLineDimensions(item) || undefined}
                            data-mobile-item-option={!item.hasDimensions || undefined}
                            className="p-2 max-md:col-span-3 max-md:order-1"
                          >
                            {skipsLineDimensions(item) ? (
                              <span className="block text-center text-zinc-400 max-md:hidden">—</span>
                            ) : item.hasDimensions ? (
                              <div className="flex items-center gap-1 justify-center">
                                <input
                                  type="number"
                                  step="any"
                                  aria-label={`Length on line ${idx + 1}`}
                                  value={item.length || ''}
                                  onChange={(e) => updateChallanItem(item.id, { length: parseFloat(e.target.value) || 0 })}
                                  placeholder="L"
                                  className="w-12 border border-zinc-300 rounded px-1.5 py-1 text-center font-mono focus:outline-none focus:border-[#420f48]"
                                />
                                {item.secondaryUom !== 'IN' && <><span className="text-zinc-400">×</span>
                                <input
                                  type="number"
                                  step="any"
                                  aria-label={`Width on line ${idx + 1}`}
                                  value={item.width || ''}
                                  onChange={(e) => updateChallanItem(item.id, { width: parseFloat(e.target.value) || 0 })}
                                  placeholder="W"
                                  className="w-12 border border-zinc-300 rounded px-1.5 py-1 text-center font-mono focus:outline-none focus:border-[#420f48]"
                                /></>}
                                <select
                                  value={item.dimUnit}
                                  onChange={(e) => updateChallanItem(item.id, { dimUnit: e.target.value as 'ft' | 'inch' })}
                                  className="border border-zinc-300 rounded px-1 py-1 text-[11px] font-mono focus:outline-none focus:border-[#420f48] cursor-pointer bg-white"
                                  title="Dimension unit (Feet or Inches)"
                                >
                                  <option value="ft">ft (′)</option>
                                  <option value="inch">in (″)</option>
                                </select>
                              </div>
                            ) : (
                              <div className="flex items-center justify-center">
                                <button
                                  type="button"
                                  onClick={() => updateChallanItem(item.id, { hasDimensions: true, length: 8, width: 4, dimUnit: 'ft' })}
                                  className="text-zinc-400 hover:text-[#420f48] hover:border-[#420f48] text-[11px] px-2 py-0.5 rounded border border-dashed border-zinc-300 cursor-pointer transition-colors"
                                  title="Click to enable dimensions (length × width) for this item"
                                >
                                  — No Dimensions —
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="p-2 text-center max-md:col-span-2">
                            <span className="mb-1 block font-semibold md:hidden">Unit</span>
                            <div className="flex min-h-11 flex-wrap items-center justify-center gap-1.5 md:hidden">
                              {item.secondaryUom ? [item.primaryUom, item.secondaryUom].map((unit) => (
                                <button
                                  key={unit}
                                  type="button"
                                  aria-pressed={unit === item.uom}
                                  onClick={() => updateChallanItem(item.id, { uom: unit })}
                                  className={`min-h-11 min-w-11 rounded-md border px-2 font-semibold ${unit === item.uom ? 'border-[#420f48] bg-[#420f48] text-white' : 'border-zinc-300 bg-white'}`}
                                >
                                  {unit}
                                </button>
                              )) : <span className="font-semibold">{item.uom || item.primaryUom}</span>}
                            </div>
                            <select
                              aria-label={`Unit on line ${idx + 1}`}
                              value={item.uom}
                              onChange={(e) => updateChallanItem(item.id, { uom: e.target.value })}
                              className="hidden w-full border border-zinc-300 rounded px-1.5 py-1 text-xs focus:outline-none focus:border-[#420f48] cursor-pointer bg-white text-center font-medium md:block"
                              title="Item Unit of Measurement"
                            >
                              {!item.uom && <option value="" disabled>Choose unit</option>}
                              <option value={item.primaryUom}>{item.primaryUom}</option>
                              {item.secondaryUom && <option value={item.secondaryUom}>{item.secondaryUom}</option>}
                            </select>
                          </td>
                          <td className="p-2 text-center">
                            <span className="mb-1 block font-semibold md:hidden">Quantity</span>
                            <input
                              type="text"
                              inputMode="decimal"
                              id={`challan-quantity-${item.id}`}
                              aria-label={`Quantity on line ${idx + 1}`}
                              value={item.quantity === 0 ? '' : item.quantity ?? ''}
                              onFocus={(event) => event.currentTarget.select()}
                              onMouseDown={(event) => {
                                if (event.button === 0 && document.activeElement !== event.currentTarget) {
                                  event.preventDefault();
                                  event.currentTarget.focus();
                                }
                              }}
                              onChange={(event) => {
                                const value = event.target.value;
                                if (/^\d*(?:\.\d*)?$/.test(value)) updateChallanItem(item.id, { quantity: value });
                              }}
                              className="w-full border border-zinc-300 rounded px-1.5 py-1 text-center font-mono font-bold focus:outline-none focus:border-[#420f48]"
                            />
                          </td>
                          <td data-mobile-item-option className="p-2 text-center max-md:col-span-3 max-md:text-right max-md:order-2">
                            {itemsList.length > 1 && (
                              <button
                                type="button"
                                disabled={quickAddLineId === item.id}
                                onClick={() => handleRemoveLineItem(item.id)}
                                className="text-zinc-400 hover:text-red-600 p-1 cursor-pointer transition-colors"
                                aria-label={`Remove item ${idx + 1}`}
                                title="Remove Row"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </td>
                          {state === 'open' && (
                            <MobileItemActions
                              columns={7}
                              more={showMore}
                              onMore={() => mobileRow.toggleMore(item.id)}
                              onNext={openNextChallanItem}
                              canAdvance={Boolean(item.itemName.trim()) && Number(item.quantity) > 0}
                              disabled={Boolean(quickAddLineId) || isSubmitting}
                            />
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <datalist id="challan-hsn-options">
                  {COMMON_HSN_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} - {c.description} ({c.gstRate}%)
                    </option>
                  ))}
                </datalist>
              </div>
              {!itemsList.some((item) => mobileRow.state(item) === 'open') && (
                <button
                  type="button"
                  onClick={openNextChallanItem}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-[#420f48] px-3 text-xs font-semibold text-white md:hidden"
                >
                  <Plus size={14} aria-hidden="true" />
                  Add Item
                </button>
              )}
            </div>

            {saveError && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{saveError}</p>}
            <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-200 pt-4">
              <Link href={REGISTER_URL} className="inline-flex min-h-11 items-center rounded border border-zinc-300 px-4 font-medium text-zinc-700 hover:bg-zinc-50">
                Cancel
              </Link>
              <button
                type="button"
                onClick={(event) => event.currentTarget.form?.requestSubmit()}
                aria-keyshortcuts="Control+Enter Meta+Enter"
                disabled={isSubmitting || Boolean(quickAddLineId)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded bg-[#420f48] px-4 font-semibold text-white hover:bg-[#52135a] disabled:opacity-60"
              >
                <Truck size={14} />
                {isSubmitting ? 'Saving…' : isEditing ? 'Save Changes' : 'Save Delivery Challan'}
                <kbd className="ml-1 hidden text-[10px] font-normal text-white/75 sm:inline">Ctrl+Enter</kbd>
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
