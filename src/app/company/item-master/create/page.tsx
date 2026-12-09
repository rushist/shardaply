'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getConfiguredItemUnits } from '@/lib/itemUnits';
import { getItemMasterConversion } from '@/lib/itemMasterConversion';
import { getUnitConversionLabel } from '@/lib/unitConversions';
import { getShortUom } from '@/lib/units';
import Link from 'next/link';
import {
  Plus,
  Barcode,
  Image as ImageIcon,
  ArrowLeft,
  X,
  Upload,
  Settings,
  GripVertical,
  Edit3,
  Trash2,
  Calculator,
} from 'lucide-react';

interface GroupOption {
  id: string;
  name: string;
}

interface UnitOption {
  id: string;
  name: string;
  uqc: string;
}

export default function CreateItemPage() {
  const router = useRouter();

  // Reference data
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [units, setUnits] = useState<UnitOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Item Configuration Slide-over Drawer (Matching Screenshot 1)
  const [showConfigDrawer, setShowConfigDrawer] = useState(false);
  const [config, setConfig] = useState({
    aliasNameEnabled: false,
    autoBarcodeEnabled: false,
    brandEnabled: false,
    printAltNameEnabled: false,
    slabwisePriceEnabled: false,
    schemeEnabled: false,
    thirdUnitEnabled: false,
    defaultPrimaryUom: 'PCS-PIECES',
    defaultSecondaryUom: '',
    defaultGstApplicable: false,
    customLengthActive: true,
    customWidthActive: true,
    customPcsActive: true,
    customSqftKgActive: false,
    customDozenActive: true,
    decimalPlaces: 2,
    rateDecimalPlaces: 2,
  });

  // Form Fields
  const [itemName, setItemName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [itemType, setItemType] = useState('Goods');
  const [useOtherCompanies, setUseOtherCompanies] = useState(false);
  const [primaryUomId, setPrimaryUomId] = useState('');
  const [secondaryUom, setSecondaryUom] = useState('');
  const [conversionRate, setConversionRate] = useState<number>(1);
  const [conversionSecondaryQty, setConversionSecondaryQty] = useState<number>(1);
  const [decimalPlaces, setDecimalPlaces] = useState(2);
  const [barcode, setBarcode] = useState('');
  const [description, setDescription] = useState('');
  const [isDescSameAsName, setIsDescSameAsName] = useState(false);

  // Dimension Calculator States (for Doors, Plywood & Direct Ratio)
  const [conversionMode, setConversionMode] = useState<'door_inch' | 'ply_ft' | 'ratio'>('ratio');
  const [doorLengthInches, setDoorLengthInches] = useState<number>(80);
  const [doorWidthInches, setDoorWidthInches] = useState<number>(32);
  const [plyLengthFeet, setPlyLengthFeet] = useState<number>(8);
  const [plyWidthFeet, setPlyWidthFeet] = useState<number>(4);

  // Quick-Add Modal States
  const [showAddGroupModal, setShowAddGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);
  const [showAddUomModal, setShowAddUomModal] = useState(false);
  const [newUomName, setNewUomName] = useState('');
  const [newUomUqc, setNewUomUqc] = useState('');
  const [savingUom, setSavingUom] = useState(false);

  // Optional toggled fields from settings
  const [aliasName, setAliasName] = useState('');
  const [brand, setBrand] = useState('');

  // Re-order level
  const [hasReorderLevel, setHasReorderLevel] = useState(false);
  const [reorderLevel, setReorderLevel] = useState('');

  // Custom Fields (Plywood & Hardware - empty by default so non-ply items don't inherit plywood dimensions!)
  const [customLengthVal, setCustomLengthVal] = useState('');
  const [customWidthVal, setCustomWidthVal] = useState('');
  const [customPcsVal, setCustomPcsVal] = useState('');
  const [customDozenVal, setCustomDozenVal] = useState('');
  const [customSqftKgVal, setCustomSqftKgVal] = useState('');

  // GST Details
  const [isGstApplicable, setIsGstApplicable] = useState(false);
  const [gstRate, setGstRate] = useState('18');
  const [hsnCode, setHsnCode] = useState('');
  const [isRcmApplicable, setIsRcmApplicable] = useState(false);

  // Pricing Details
  const [mrp, setMrp] = useState('');
  const [discountOnMrp, setDiscountOnMrp] = useState('');
  const [primaryUomPrice, setPrimaryUomPrice] = useState('');
  const [primaryPriceWithGst, setPrimaryPriceWithGst] = useState(false);
  const [discount, setDiscount] = useState('');
  const [incomeLedger, setIncomeLedger] = useState('Sale');
  const [incomeUom, setIncomeUom] = useState('');
  const [secondaryUomPrice, setSecondaryUomPrice] = useState('');
  const [purchaseSecondaryUomPrice, setPurchaseSecondaryUomPrice] = useState('');

  const [purchasePrice, setPurchasePrice] = useState('');
  const [purchasePriceWithGst, setPurchasePriceWithGst] = useState(false);
  const [expenseLedger, setExpenseLedger] = useState('Purchase');
  const [purchaseDiscount, setPurchaseDiscount] = useState('');
  const [expenseUom, setExpenseUom] = useState('');
  const [rateDecimalPlaces, setRateDecimalPlaces] = useState(2);

  // Opening Stock Details
  const [openingStockQty, setOpeningStockQty] = useState('');
  const [openingStockRate, setOpeningStockRate] = useState('');
  const [openingStockWithGst, setOpeningStockWithGst] = useState(false);

  // UI status
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [returnUrl, setReturnUrl] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  const primaryUnit = getShortUom(units.find(unit => unit.id === primaryUomId)?.uqc) || 'PCS';
  const unitConversion = getItemMasterConversion(primaryUnit, secondaryUom, conversionRate, conversionSecondaryQty);
  const conversionLabel = getUnitConversionLabel(primaryUnit, secondaryUom, unitConversion.factor, decimalPlaces);

  const handleConversionQtyChange = (newSecondaryQty: number, newPrimaryQty = conversionRate) => {
    setConversionSecondaryQty(newSecondaryQty);
    const factor = getItemMasterConversion(primaryUnit, secondaryUom, newPrimaryQty, newSecondaryQty).factor;
    if (secondaryUomPrice) {
      const rate = parseFloat(secondaryUomPrice) || 0;
      const piecePrice = (factor * rate).toFixed(rateDecimalPlaces);
      setPrimaryUomPrice(piecePrice);
      if (!mrp || parseFloat(mrp) === 0) setMrp(piecePrice);
    }
    if (purchaseSecondaryUomPrice) {
      const pRate = parseFloat(purchaseSecondaryUomPrice) || 0;
      const pPiecePrice = (factor * pRate).toFixed(rateDecimalPlaces);
      setPurchasePrice(pPiecePrice);
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const ret = params.get('returnUrl');
      if (ret) setReturnUrl(ret);
    }
  }, []);

  // Update door dimensions (inches) -> sqft = (L * W) / 144
  const handleDoorDimensionChange = (l: number, w: number, dec: number = decimalPlaces) => {
    setDoorLengthInches(l);
    setDoorWidthInches(w);
    setCustomLengthVal(`${l} in`);
    setCustomWidthVal(`${w} in`);
    const rawSqft = (l * w) / 144;
    const sqft = parseFloat(rawSqft.toFixed(dec));
    setConversionRate(1);
    setConversionSecondaryQty(sqft);

    // Sync sales price if rate per sqft exists
    if (secondaryUomPrice) {
      const rate = parseFloat(secondaryUomPrice) || 0;
      const piecePrice = (sqft * rate).toFixed(rateDecimalPlaces);
      setPrimaryUomPrice(piecePrice);
      if (!mrp || parseFloat(mrp) === 0) setMrp(piecePrice);
    }

    // Sync purchase price if purchase rate per sqft exists
    if (purchaseSecondaryUomPrice) {
      const pRate = parseFloat(purchaseSecondaryUomPrice) || 0;
      const pPiecePrice = (sqft * pRate).toFixed(rateDecimalPlaces);
      setPurchasePrice(pPiecePrice);
    }
  };

  // Update plywood dimensions (feet) -> sqft = L * W
  const handlePlyDimensionChange = (l: number, w: number, dec: number = decimalPlaces) => {
    setPlyLengthFeet(l);
    setPlyWidthFeet(w);
    setCustomLengthVal(`${l} ft`);
    setCustomWidthVal(`${w} ft`);
    const rawSqft = l * w;
    const sqft = parseFloat(rawSqft.toFixed(dec));
    setConversionRate(1);
    setConversionSecondaryQty(sqft);

    // Sync sales price if rate per sqft exists
    if (secondaryUomPrice) {
      const rate = parseFloat(secondaryUomPrice) || 0;
      const piecePrice = (sqft * rate).toFixed(rateDecimalPlaces);
      setPrimaryUomPrice(piecePrice);
      if (!mrp || parseFloat(mrp) === 0) setMrp(piecePrice);
    }

    // Sync purchase price if purchase rate per sqft exists
    if (purchaseSecondaryUomPrice) {
      const pRate = parseFloat(purchaseSecondaryUomPrice) || 0;
      const pPiecePrice = (sqft * pRate).toFixed(rateDecimalPlaces);
      setPurchasePrice(pPiecePrice);
    }
  };

  const handleItemNameChange = (name: string) => {
    setItemName(name);
    const catName = groups.find((g) => g.id === categoryId)?.name || '';
    const { dimensionKind } = getConfiguredItemUnits({ name, group: { name: catName }, secondaryUom });
    const isChannel = dimensionKind === 'length-inch';
    const isDoor = dimensionKind === 'area-inch';
    const isPly = dimensionKind === 'area-ft';

    if (isChannel) {
      setConversionMode('ratio');
      const inchMatch =
        name.match(/\b(1[02468]|2[02468]|3[026]|4[0])(?:\s*(?:''|″|"|in|inch|inches))?\b/i) ||
        name.match(/(\d+(?:\.\d+)?)\s*(?:''|″|"|in|inch|inches)?(?:\s|$)/i);
      let inches = 16;
      if (inchMatch) {
        const val = parseFloat(inchMatch[1]);
        if (val >= 6 && val <= 48) inches = val;
      }
      setConversionRate(1);
      handleConversionQtyChange(inches);
    } else if (isDoor) {
      setConversionMode('door_inch');
      const dimMatch = name.match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
      if (dimMatch) {
        const l = parseFloat(dimMatch[1]);
        const w = parseFloat(dimMatch[2]);
        handleDoorDimensionChange(l, w);
      } else {
        handleDoorDimensionChange(doorLengthInches, doorWidthInches);
      }
    } else if (isPly) {
      setConversionMode('ply_ft');
      const dimMatch = name.match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
      if (dimMatch) {
        const l = parseFloat(dimMatch[1]);
        const w = parseFloat(dimMatch[2]);
        handlePlyDimensionChange(l, w);
      } else {
        handlePlyDimensionChange(plyLengthFeet, plyWidthFeet);
      }
    }
  };

  const handleSecondaryUomChange = (value: string) => {
    setSecondaryUom(value);
    const groupName = groups.find(g => g.id === categoryId)?.name || '';
    const { dimensionKind } = getConfiguredItemUnits({ name: itemName, group: { name: groupName }, secondaryUom: value });
    if (dimensionKind === 'area-inch') {
      setConversionMode('door_inch');
      handleDoorDimensionChange(doorLengthInches, doorWidthInches);
    } else if (dimensionKind === 'area-ft') {
      setConversionMode('ply_ft');
      handlePlyDimensionChange(plyLengthFeet, plyWidthFeet);
    } else {
      setConversionMode('ratio');
      setCustomLengthVal('');
      setCustomWidthVal('');
      if (!value) {
        setConversionRate(1);
        setConversionSecondaryQty(1);
        setSecondaryUomPrice('');
        setPurchaseSecondaryUomPrice('');
      }
    }
  };

  const handleCategoryChange = (catId: string) => {
    setCategoryId(catId);
    const catName = groups.find((g) => g.id === catId)?.name || '';
    const { dimensionKind } = getConfiguredItemUnits({ name: itemName, group: { name: catName }, secondaryUom });
    const isChannel = dimensionKind === 'length-inch';
    if (isChannel) {
      setConversionMode('ratio');
      setConversionRate(1);
      handleConversionQtyChange(16);
    } else if (dimensionKind === 'area-inch') {
      setConversionMode('door_inch');
      handleDoorDimensionChange(doorLengthInches, doorWidthInches);
    } else if (dimensionKind === 'area-ft') {
      setConversionMode('ply_ft');
      handlePlyDimensionChange(plyLengthFeet, plyWidthFeet);
    }
  };

  useEffect(() => {
    async function loadData() {
      try {
        const [grpRes, uomRes, cfgRes] = await Promise.all([
          fetch('/api/item-groups'),
          fetch('/api/units'),
          fetch('/api/item-configuration'),
        ]);
        const grpData = await grpRes.json();
        const uomData = await uomRes.json();
        const cfgData = await cfgRes.json();

        if (Array.isArray(grpData)) {
          setGroups(grpData);
          if (grpData.length > 0) setCategoryId(grpData[0].id);
        }
        if (Array.isArray(uomData)) {
          setUnits(uomData);
          const defaultUom =
            uomData.find((u: any) => u.name === 'PIECES') ||
            uomData.find((u: any) => u.name === 'SQUARE FEET') ||
            uomData[0];
          if (defaultUom) setPrimaryUomId(defaultUom.id);
        }
        if (cfgData && !cfgData.error) {
          setConfig(cfgData);
          setIsGstApplicable(cfgData.defaultGstApplicable || false);
          if (cfgData.decimalPlaces !== undefined) setDecimalPlaces(cfgData.decimalPlaces);
          if (cfgData.rateDecimalPlaces !== undefined) setRateDecimalPlaces(cfgData.rateDecimalPlaces);
        }

        // Check for edit mode
        if (typeof window !== 'undefined') {
          const urlParams = new URLSearchParams(window.location.search);
          const editId = urlParams.get('id');
          if (editId) {
            setEditingItemId(editId);
            const itemRes = await fetch(`/api/items/${editId}`);
            if (itemRes.ok) {
              const itemData = await itemRes.json();
              setItemName(itemData.name || '');
              if (itemData.groupId) setCategoryId(itemData.groupId);
              if (itemData.primaryUomId) setPrimaryUomId(itemData.primaryUomId);
              setItemType(itemData.itemType || 'Goods');
              setUseOtherCompanies(Boolean(itemData.useInOtherCompanies));
              setSecondaryUom(itemData.secondaryUom || '');
              setConversionRate(itemData.conversionRate || 1);
              setConversionSecondaryQty(itemData.conversionSecondaryQty || 1);
              if (itemData.decimalPlaces !== undefined) setDecimalPlaces(itemData.decimalPlaces);
              if (itemData.rateDecimalPlaces !== undefined) setRateDecimalPlaces(itemData.rateDecimalPlaces);
              setBarcode(itemData.barcode || '');
              setDescription(itemData.description || '');
              setIsDescSameAsName(Boolean(itemData.isDescriptionSame));
              setHasReorderLevel(Boolean(itemData.hasReorderLevel));
              setReorderLevel(itemData.reorderLevel ? String(itemData.reorderLevel) : '');
              setCustomLengthVal(itemData.customLengthDefault || '');
              setCustomWidthVal(itemData.customWidthDefault || '');
              setCustomPcsVal(itemData.customPcsDefault || '');
              setIsGstApplicable(Boolean(itemData.isGstApplicable));
              setIsRcmApplicable(Boolean(itemData.isRcmApplicable));
              setGstRate(itemData.gstRate !== undefined ? String(itemData.gstRate) : '18');
              setHsnCode(itemData.hsnCode || '');
              setMrp(itemData.mrp ? String(itemData.mrp) : '');
              setPrimaryUomPrice(itemData.primaryUomPrice ? String(itemData.primaryUomPrice) : '');
              setPrimaryPriceWithGst(Boolean(itemData.primaryUomPriceWithGst));
              setSecondaryUomPrice(itemData.secondaryUomPrice ? String(itemData.secondaryUomPrice) : '');
              setIncomeLedger(itemData.incomeLedger || 'Sales');
              setPurchasePrice(itemData.purchasePrice ? String(itemData.purchasePrice) : '');
              setPurchasePriceWithGst(Boolean(itemData.purchasePriceWithGst));
              setPurchaseSecondaryUomPrice(itemData.purchaseSecondaryPrice ? String(itemData.purchaseSecondaryPrice) : '');
              setExpenseLedger(itemData.expenseLedger || 'Purchase');
              setOpeningStockQty(itemData.openingStockQty ? String(itemData.openingStockQty) : '');
              setOpeningStockRate(itemData.openingStockRate ? String(itemData.openingStockRate) : '');
              setOpeningStockWithGst(Boolean(itemData.openingStockRateWithGst));

              const { dimensionKind } = getConfiguredItemUnits(itemData);
              const isChannel = dimensionKind === 'length-inch';
              const isDoor = dimensionKind === 'area-inch';
              const isPly = dimensionKind === 'area-ft';

              if (isChannel) {
                setConversionMode('ratio');
              } else if (isDoor) {
                setConversionMode('door_inch');
                const dimMatch = (itemData.name || '').match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
                if (dimMatch) {
                  setDoorLengthInches(parseFloat(dimMatch[1]));
                  setDoorWidthInches(parseFloat(dimMatch[2]));
                }
              } else if (isPly) {
                setConversionMode('ply_ft');
                const dimMatch = (itemData.name || '').match(/(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)/);
                if (dimMatch) {
                  setPlyLengthFeet(parseFloat(dimMatch[1]));
                  setPlyWidthFeet(parseFloat(dimMatch[2]));
                }
              }
            }
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handleSaveConfig = async () => {
    try {
      await fetch('/api/item-configuration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (config.decimalPlaces !== undefined) setDecimalPlaces(config.decimalPlaces);
      if (config.rateDecimalPlaces !== undefined) setRateDecimalPlaces(config.rateDecimalPlaces);
      setShowConfigDrawer(false);
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddGroup = async () => {
    if (!newGroupName.trim()) return;
    try {
      setSavingGroup(true);
      const res = await fetch('/api/item-groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newGroupName.trim() }),
      });
      const created = await res.json();
      if (created && created.id) {
        setGroups((prev) => [...prev, created]);
        setCategoryId(created.id);
        setNewGroupName('');
        setShowAddGroupModal(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingGroup(false);
    }
  };

  const handleAddUom = async () => {
    if (!newUomName.trim() || !newUomUqc.trim()) return;
    try {
      setSavingUom(true);
      const res = await fetch('/api/units', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newUomName.trim().toUpperCase(),
          uqc: newUomUqc.trim().toUpperCase(),
        }),
      });
      const created = await res.json();
      if (created && created.id) {
        setUnits((prev) => [...prev, created]);
        setPrimaryUomId(created.id);
        setNewUomName('');
        setNewUomUqc('');
        setShowAddUomModal(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSavingUom(false);
    }
  };

  const handleSubmit = async (andNew = false) => {
    if (!itemName.trim()) {
      setErrorMsg('Item Name is required');
      return;
    }
    if (!categoryId) {
      setErrorMsg('Item Category is required');
      return;
    }
    if (!primaryUomId) {
      setErrorMsg('Primary Unit of Measurement is required');
      return;
    }

    try {
      setSaving(true);
      const url = editingItemId ? `/api/items/${editingItemId}` : '/api/items';
      const method = editingItemId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: itemName,
          groupId: categoryId,
          itemType,
          useInOtherCompanies: useOtherCompanies,
          primaryUomId,
          secondaryUom: secondaryUom || null,
          conversionRate: secondaryUom ? unitConversion.primaryQuantity : 1.0,
          conversionSecondaryQty: secondaryUom ? unitConversion.secondaryQuantity : 1.0,
          decimalPlaces,
          barcode,
          description: isDescSameAsName ? itemName : description,
          isDescriptionSame: isDescSameAsName,
          hasReorderLevel,
          reorderLevel: hasReorderLevel && reorderLevel ? parseFloat(reorderLevel) : null,
          customLengthEnabled: Boolean(customLengthVal),
          customLengthDefault: customLengthVal || null,
          customWidthEnabled: Boolean(customWidthVal),
          customWidthDefault: customWidthVal || null,
          customPcsEnabled: Boolean(customPcsVal),
          customPcsDefault: customPcsVal || null,
          customDozenEnabled: Boolean(customDozenVal),
          customDozenDefault: customDozenVal || null,
          isGstApplicable,
          isRcmApplicable,
          gstRate: isGstApplicable ? parseFloat(gstRate) || 0 : 0,
          hsnCode,
          mrp: parseFloat(mrp) || 0,
          discountOnMrp: parseFloat(discountOnMrp) || 0,
          primaryUomPrice: parseFloat(primaryUomPrice) || 0,
          primaryUomPriceWithGst: primaryPriceWithGst,
          discount: parseFloat(discount) || 0,
          incomeLedger,
          incomeUom,
          secondaryUomPrice: parseFloat(secondaryUomPrice) || 0,
          purchasePrice: parseFloat(purchasePrice) || 0,
          purchasePriceWithGst,
          purchaseSecondaryPrice: parseFloat(purchaseSecondaryUomPrice) || 0,
          expenseLedger,
          purchaseDiscount: parseFloat(purchaseDiscount) || 0,
          expenseUom,
          rateDecimalPlaces,
          openingStockQty: parseFloat(openingStockQty) || 0,
          openingStockRate: parseFloat(openingStockRate) || 0,
          openingStockRateWithGst: openingStockWithGst,
          status: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to save item');
      }

      const created = await res.json();

      if (andNew) {
        setItemName('');
        setDescription('');
        setMrp('');
        setPrimaryUomPrice('');
        setSecondaryUomPrice('');
        setPurchasePrice('');
        setPurchaseSecondaryUomPrice('');
        setOpeningStockQty('');
      } else {
        if (returnUrl) {
          const sep = returnUrl.includes('?') ? '&' : '?';
          router.push(`${returnUrl}${sep}newItemId=${created?.id || ''}`);
        } else {
          router.push('/company/item-master');
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-3 sm:p-4 w-full space-y-4 relative">
      {/* Return URL Notification Banner */}
      {returnUrl && (
        <div className="flex items-center justify-between px-4 py-2.5 bg-purple-50 border border-purple-200 rounded-md text-xs text-[#420f48]">
          <div className="flex items-center gap-2 font-medium">
            <ArrowLeft size={14} />
            <span>Adding item for Sales Invoice. You will be redirected back once saved.</span>
          </div>
          <Link
            href={returnUrl}
            className="px-2.5 py-1 text-xs bg-white border border-purple-300 rounded font-semibold text-[#420f48] hover:bg-purple-100"
          >
            Back to Sale
          </Link>
        </div>
      )}

      {/* Top Title & Navigation */}
      <div className="flex items-center justify-between bg-white px-5 py-3 rounded-md shadow-xs border border-zinc-200">
        <div className="flex items-center gap-3">
          <Link
            href={returnUrl || '/company/item-master'}
            className="p-1 hover:bg-zinc-100 rounded text-zinc-600"
          >
            <ArrowLeft size={16} />
          </Link>
          <h2 className="text-base font-bold text-[#420f48]">Add Item</h2>
        </div>

        {/* Configuration Gear Icon (Replicating Screenshot 1) */}
        <button
          onClick={() => setShowConfigDrawer(true)}
          title="Open Item Configuration"
          className="p-2 border border-zinc-200 hover:border-[#420f48] rounded text-zinc-600 hover:text-[#420f48] transition-colors flex items-center gap-1.5 text-xs font-semibold"
        >
          <Settings size={15} />
          <span className="hidden sm:inline">Settings</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3 text-xs text-red-600 bg-red-50 rounded border border-red-200">
          {errorMsg}
        </div>
      )}

      {/* Main Form Container */}
      <div className="space-y-4">
        {/* Card 1: Basic Information & Media */}
        <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            <div className="lg:col-span-3 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Item Name */}
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Item Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      maxLength={1000}
                      value={itemName}
                      onChange={(e) => handleItemNameChange(e.target.value)}
                      placeholder="e.g. Century Marine Ply 18mm 8x4, Flush Door 80x32"
                      className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] focus:ring-1 focus:ring-[#420f48]"
                      autoFocus
                    />
                    <span className="absolute right-2 bottom-2 text-[10px] text-zinc-400">
                      {1000 - itemName.length}
                    </span>
                  </div>
                </div>

                {/* Item Category (Group) */}
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Item Category <span className="text-red-500">*</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <select
                      value={categoryId}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                    >
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowAddGroupModal(true)}
                      title="Quick Add Category"
                      className="p-2 border border-zinc-300 rounded hover:bg-zinc-100 text-[#420f48] shrink-0"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Optional Alias Name & Brand if enabled in settings */}
              {(config.aliasNameEnabled || config.brandEnabled) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {config.aliasNameEnabled && (
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                        Alias Name For Item
                      </label>
                      <input
                        type="text"
                        value={aliasName}
                        onChange={(e) => setAliasName(e.target.value)}
                        placeholder="Short code / nickname"
                        className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                      />
                    </div>
                  )}
                  {config.brandEnabled && (
                    <div>
                      <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                        Brand
                      </label>
                      <input
                        type="text"
                        value={brand}
                        onChange={(e) => setBrand(e.target.value)}
                        placeholder="e.g. Century, Greenply, Kitply"
                        className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Item Type & Use in other companies */}
              <div className="flex flex-wrap items-center gap-6 pt-1">
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-semibold text-zinc-700">Item Type:</span>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="itemType"
                      value="Goods"
                      checked={itemType === 'Goods'}
                      onChange={() => setItemType('Goods')}
                      className="text-[#420f48] focus:ring-0"
                    />
                    <span>Goods</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="itemType"
                      value="Service"
                      checked={itemType === 'Service'}
                      onChange={() => setItemType('Service')}
                      className="text-[#420f48] focus:ring-0"
                    />
                    <span>Service</span>
                  </label>
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={useOtherCompanies}
                    onChange={(e) => setUseOtherCompanies(e.target.checked)}
                    className="rounded text-[#420f48] focus:ring-0"
                  />
                  <span>Use In Other Companies</span>
                </label>
              </div>

              {/* Units & Barcode Row */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Primary Unit of Measurement <span className="text-red-500">*</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <select
                      value={primaryUomId}
                      onChange={(e) => setPrimaryUomId(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                    >
                      {units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.uqc} - {u.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowAddUomModal(true)}
                      title="Quick Add Unit"
                      className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 text-[#420f48]"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Secondary Unit of Measurement
                  </label>
                  <div className="flex items-center gap-1">
                    <select
                      value={secondaryUom}
                      onChange={(e) => handleSecondaryUomChange(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                    >
                      <option value="">None</option>
                      {units.map((u) => (
                        <option key={u.id} value={`${u.uqc}-${u.name}`}>
                          {u.uqc}-{u.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowAddUomModal(true)}
                      title="Quick Add Unit"
                      className="p-1.5 border border-zinc-300 rounded hover:bg-zinc-100 text-[#420f48]"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Barcode / Sku
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="Scan or enter barcode"
                      className="w-full pl-3 pr-8 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                    />
                    <Barcode className="absolute right-2.5 top-2 text-zinc-400" size={14} />
                  </div>
                </div>
              </div>

              {/* Conversion Rate & Dimension Calculator Section (Rendered when Secondary UOM is selected) */}
              {secondaryUom && (
                <div className="p-4 bg-purple-50/70 border border-purple-200 rounded-lg space-y-3.5 shadow-2xs">
                  {/* Header & Decimal Places Precision Chooser */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-200/80 pb-2.5">
                    <div className="flex items-center gap-1.5 font-bold text-xs text-[#420f48]">
                      <Calculator size={15} />
                      <span>Unit Conversion &amp; Dimension Calculator</span>
                    </div>

                    {/* Admin Decimal Places Chooser */}
                    <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded border border-purple-200 shadow-2xs">
                      <label className="text-[11px] font-semibold text-zinc-700">
                        Decimal Places:
                      </label>
                      <select
                        value={decimalPlaces}
                        onChange={(e) => {
                          const dec = Number(e.target.value);
                          setDecimalPlaces(dec);
                          if (conversionMode === 'door_inch') {
                            handleDoorDimensionChange(doorLengthInches, doorWidthInches, dec);
                          } else if (conversionMode === 'ply_ft') {
                            handlePlyDimensionChange(plyLengthFeet, plyWidthFeet, dec);
                          }
                        }}
                        title="Admin Setting: Choose number of decimal places for quantity and SQF"
                        className="text-xs font-bold bg-transparent text-[#420f48] focus:outline-none cursor-pointer"
                      >
                        <option value={0}>0 (e.g. 18)</option>
                        <option value={1}>1 (e.g. 17.8)</option>
                        <option value={2}>2 (e.g. 17.78)</option>
                        <option value={3}>3 (e.g. 17.778)</option>
                        <option value={4}>4 (e.g. 17.7778)</option>
                      </select>
                    </div>
                  </div>

                  {/* Mode Selector Tabs */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setConversionMode('door_inch');
                        handleDoorDimensionChange(doorLengthInches, doorWidthInches);
                      }}
                      className={`px-3 py-1.5 text-xs rounded-md font-semibold border transition-all cursor-pointer ${
                        conversionMode === 'door_inch'
                          ? 'bg-[#420f48] text-white border-[#420f48] shadow-xs'
                          : 'bg-white text-zinc-700 border-purple-200 hover:bg-purple-100/50'
                      }`}
                    >
                      🚪 Doors (Inches ÷ 144 = SQF)
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setConversionMode('ply_ft');
                        handlePlyDimensionChange(plyLengthFeet, plyWidthFeet);
                      }}
                      className={`px-3 py-1.5 text-xs rounded-md font-semibold border transition-all cursor-pointer ${
                        conversionMode === 'ply_ft'
                          ? 'bg-[#420f48] text-white border-[#420f48] shadow-xs'
                          : 'bg-white text-zinc-700 border-purple-200 hover:bg-purple-100/50'
                      }`}
                    >
                      🪵 Plywood / Sheet (Feet L × W = SQF)
                    </button>

                    <button
                      type="button"
                      onClick={() => setConversionMode('ratio')}
                      className={`px-3 py-1.5 text-xs rounded-md font-semibold border transition-all cursor-pointer ${
                        conversionMode === 'ratio'
                          ? 'bg-[#420f48] text-white border-[#420f48] shadow-xs'
                          : 'bg-white text-zinc-700 border-purple-200 hover:bg-purple-100/50'
                      }`}
                    >
                      ⚖️ Direct Ratio (1 {units.find((u) => u.id === primaryUomId)?.uqc || 'PCS'} = X {secondaryUom ? (secondaryUom.includes('-') ? secondaryUom.split('-')[0].trim() : secondaryUom) : 'Unit'})
                    </button>
                  </div>

                  {/* TAB 1: DOORS (INCHES DIVIDED BY 144) */}
                  {conversionMode === 'door_inch' && (
                    <div className="bg-white p-3.5 rounded-md border border-purple-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#420f48] uppercase tracking-wide">
                          Enter Door Dimensions in Inches:
                        </span>
                        <span className="text-[11px] text-zinc-500 font-medium">
                          Formula: (Length in × Width in) ÷ 144 = Sq.Ft
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 items-end">
                        <div>
                          <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                            Length (inches) <span className="text-red-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="any"
                              min="1"
                              value={doorLengthInches}
                              onChange={(e) =>
                                handleDoorDimensionChange(parseFloat(e.target.value) || 0, doorWidthInches)
                              }
                              placeholder="e.g. 80"
                              className="w-full px-3 py-1.5 text-xs font-bold border border-purple-300 rounded focus:border-[#420f48] focus:outline-none"
                            />
                            <span className="absolute right-2.5 top-1.5 text-xs font-bold text-zinc-400">″</span>
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                            Width (inches) <span className="text-red-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="any"
                              min="1"
                              value={doorWidthInches}
                              onChange={(e) =>
                                handleDoorDimensionChange(doorLengthInches, parseFloat(e.target.value) || 0)
                              }
                              placeholder="e.g. 32"
                              className="w-full px-3 py-1.5 text-xs font-bold border border-purple-300 rounded focus:border-[#420f48] focus:outline-none"
                            />
                            <span className="absolute right-2.5 top-1.5 text-xs font-bold text-zinc-400">″</span>
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                            Standard Door Presets:
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {[
                              { label: '80″ × 32″ (17.78 SQF)', l: 80, w: 32 },
                              { label: '78″ × 30″ (16.25 SQF)', l: 78, w: 30 },
                              { label: '81″ × 33″ (18.56 SQF)', l: 81, w: 33 },
                              { label: '84″ × 36″ (21.00 SQF)', l: 84, w: 36 },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => handleDoorDimensionChange(preset.l, preset.w)}
                                className={`px-2 py-1 text-[10.5px] font-semibold rounded border cursor-pointer transition-colors ${
                                  doorLengthInches === preset.l && doorWidthInches === preset.w
                                    ? 'bg-[#420f48] text-white border-[#420f48]'
                                    : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-purple-300'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Live Calculation Result Banner */}
                      <div className="p-2.5 bg-purple-50/80 rounded border border-purple-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-[#420f48]">
                          <strong>Calculation:</strong> {doorLengthInches}″ × {doorWidthInches}″ ={' '}
                          {(doorLengthInches * doorWidthInches).toLocaleString()} sq.in ÷ 144 ={' '}
                          <span className="font-extrabold text-sm underline">
                            {conversionSecondaryQty.toFixed(decimalPlaces)} SQF
                          </span>
                        </div>
                        <div className="px-2.5 py-0.5 bg-white text-[#420f48] rounded border border-purple-300 text-xs font-bold shadow-2xs">
                          1 {units.find((u) => u.id === primaryUomId)?.uqc || 'PCS'} ={' '}
                          {conversionSecondaryQty.toFixed(decimalPlaces)} SQF
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: PLYWOOD / SHEETS (FEET L X W) */}
                  {conversionMode === 'ply_ft' && (
                    <div className="bg-white p-3.5 rounded-md border border-purple-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#420f48] uppercase tracking-wide">
                          Enter Plywood / Sheet Dimensions in Feet:
                        </span>
                        <span className="text-[11px] text-zinc-500 font-medium">
                          Formula: Length ft × Width ft = Sq.Ft
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 items-end">
                        <div>
                          <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                            Length (feet) <span className="text-red-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="any"
                              min="0.1"
                              value={plyLengthFeet}
                              onChange={(e) =>
                                handlePlyDimensionChange(parseFloat(e.target.value) || 0, plyWidthFeet)
                              }
                              placeholder="e.g. 8"
                              className="w-full px-3 py-1.5 text-xs font-bold border border-purple-300 rounded focus:border-[#420f48] focus:outline-none"
                            />
                            <span className="absolute right-2.5 top-1.5 text-xs font-bold text-zinc-400">ft</span>
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                            Width (feet) <span className="text-red-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="number"
                              step="any"
                              min="0.1"
                              value={plyWidthFeet}
                              onChange={(e) =>
                                handlePlyDimensionChange(plyLengthFeet, parseFloat(e.target.value) || 0)
                              }
                              placeholder="e.g. 4"
                              className="w-full px-3 py-1.5 text-xs font-bold border border-purple-300 rounded focus:border-[#420f48] focus:outline-none"
                            />
                            <span className="absolute right-2.5 top-1.5 text-xs font-bold text-zinc-400">ft</span>
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                            Standard Plywood Presets:
                          </label>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {[
                              { label: '8′ × 4′ (32 SQF)', l: 8, w: 4 },
                              { label: '7′ × 4′ (28 SQF)', l: 7, w: 4 },
                              { label: '6′ × 4′ (24 SQF)', l: 6, w: 4 },
                              { label: '7′ × 3′ (21 SQF)', l: 7, w: 3 },
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => handlePlyDimensionChange(preset.l, preset.w)}
                                className={`px-2 py-1 text-[10.5px] font-semibold rounded border cursor-pointer transition-colors ${
                                  plyLengthFeet === preset.l && plyWidthFeet === preset.w
                                    ? 'bg-[#420f48] text-white border-[#420f48]'
                                    : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-purple-300'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Live Calculation Result Banner */}
                      <div className="p-2.5 bg-purple-50/80 rounded border border-purple-200 flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-[#420f48]">
                          <strong>Calculation:</strong> {plyLengthFeet} ft × {plyWidthFeet} ft ={' '}
                          <span className="font-extrabold text-sm underline">
                            {conversionSecondaryQty.toFixed(decimalPlaces)} SQF
                          </span>
                        </div>
                        <div className="px-2.5 py-0.5 bg-white text-[#420f48] rounded border border-purple-300 text-xs font-bold shadow-2xs">
                          1 {units.find((u) => u.id === primaryUomId)?.uqc || 'PCS'} ={' '}
                          {conversionSecondaryQty.toFixed(decimalPlaces)} SQF
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: DIRECT RATIO (FOR BOTTLES, BOXES, CHANNELS, ETC.) */}
                  {conversionMode === 'ratio' && (
                    <div className="bg-white p-3.5 rounded-md border border-purple-200 space-y-3">
                      <div className="text-xs font-bold text-[#420f48] mb-1">
                        Enter Direct Conversion Ratio:
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <div className="flex flex-col items-center">
                          <input
                            type="number"
                            step="any"
                            min="0.0001"
                            value={unitConversion.primaryQuantity}
                            readOnly={unitConversion.fixed}
                            onChange={(e) => {
                              const primaryQuantity = parseFloat(e.target.value) || 1;
                              setConversionRate(primaryQuantity);
                              handleConversionQtyChange(conversionSecondaryQty, primaryQuantity);
                            }}
                            className="w-20 px-2 py-1.5 text-center font-bold text-xs border border-purple-300 rounded focus:outline-none focus:border-[#420f48] bg-white shadow-2xs"
                          />
                          <span className="text-[11px] font-semibold text-zinc-600 mt-1">
                            ({units.find((u) => u.id === primaryUomId)?.uqc || 'PCS'})
                          </span>
                        </div>

                        <span className="text-lg font-bold text-[#420f48] px-2 mb-3">=</span>

                        <div className="flex flex-col items-center">
                          <input
                            type="number"
                            step="any"
                            min="0.0001"
                            value={unitConversion.secondaryQuantity}
                            readOnly={unitConversion.fixed}
                            onChange={(e) => handleConversionQtyChange(parseFloat(e.target.value) || 1)}
                            className="w-20 px-2 py-1.5 text-center font-bold text-xs border border-purple-300 rounded focus:outline-none focus:border-[#420f48] bg-white shadow-2xs"
                          />
                          <span className="text-[11px] font-semibold text-zinc-600 mt-1">
                            ({secondaryUom ? (secondaryUom.includes('-') ? secondaryUom.split('-')[0].trim() : secondaryUom) : 'Unit'})
                          </span>
                        </div>
                      </div>

                      {/* Live Calculation Result Banner for Direct Ratio */}
                      {secondaryUom && conversionSecondaryQty > 0 && (
                        <div className="p-2.5 bg-purple-50/80 rounded border border-purple-200 flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs text-[#420f48]">
                            <strong>Conversion:</strong>{' '}
                            <span className="font-extrabold text-sm underline">
                              {conversionLabel}
                            </span>
                            {secondaryUomPrice && parseFloat(secondaryUomPrice) > 0 && (
                              <span className="ml-2 font-mono text-zinc-700">
                                (at ₹{parseFloat(secondaryUomPrice).toFixed(2)} / {secondaryUom.includes('-') ? secondaryUom.split('-')[0].trim() : secondaryUom} ={' '}
                                <strong>₹{(unitConversion.factor * parseFloat(secondaryUomPrice)).toFixed(rateDecimalPlaces)}</strong> per {units.find((u) => u.id === primaryUomId)?.uqc || 'PCS'})
                              </span>
                            )}
                          </div>
                          <div className="px-2.5 py-0.5 bg-white text-[#420f48] rounded border border-purple-300 text-xs font-bold shadow-2xs">
                            {conversionLabel}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Description */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-semibold text-zinc-700">
                    Item Description
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-zinc-600">
                    <input
                      type="checkbox"
                      checked={isDescSameAsName}
                      onChange={(e) => {
                        setIsDescSameAsName(e.target.checked);
                        if (e.target.checked) setDescription(itemName);
                      }}
                      className="rounded text-[#420f48] focus:ring-0"
                    />
                    <span>Same As Item Name</span>
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter detailed specifications (e.g. BWP Grade, Gurjan Core, Calibrated)"
                  className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                />
              </div>
            </div>

            {/* Right: Image Uploader */}
            <div className="flex flex-col items-center justify-center p-4 border border-dashed border-zinc-300 rounded-lg bg-zinc-50/50">
              <span className="text-xs font-semibold text-zinc-700 mb-2">Main Item Image</span>
              <div className="w-24 h-24 bg-white border border-zinc-200 rounded flex flex-col items-center justify-center text-zinc-400 mb-2">
                <ImageIcon size={32} />
              </div>
              <span className="text-[10px] text-zinc-400 text-center mb-3">
                Allowed types: png, jpg, jpeg
              </span>
              <label className="px-3 py-1 bg-white border border-zinc-300 hover:bg-zinc-100 rounded text-xs font-medium text-zinc-700 cursor-pointer flex items-center gap-1">
                <Upload size={12} />
                <span>Upload Image</span>
                <input type="file" accept="image/*" className="hidden" />
              </label>
            </div>
          </div>
        </div>

        {/* Card 2: Custom Fields (Configurable from Drawer) */}
        <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
            <h3 className="font-bold text-xs text-[#420f48]">
              Plywood & Hardware Dimensions / Custom Fields
            </h3>
            <span className="text-[11px] text-zinc-500">
              Active fields configured from Settings
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {/* Length */}
            {config.customLengthActive && (
              <div className="flex items-center gap-3 p-2 bg-zinc-50 rounded border border-zinc-200">
                <span className="text-xs font-semibold text-zinc-700 w-20">Length:</span>
                <input
                  type="text"
                  value={customLengthVal}
                  onChange={(e) => setCustomLengthVal(e.target.value)}
                  placeholder="e.g. 8 ft, 7 ft"
                  className="flex-1 px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white"
                />
              </div>
            )}

            {/* Width */}
            {config.customWidthActive && (
              <div className="flex items-center gap-3 p-2 bg-zinc-50 rounded border border-zinc-200">
                <span className="text-xs font-semibold text-zinc-700 w-20">Width:</span>
                <input
                  type="text"
                  value={customWidthVal}
                  onChange={(e) => setCustomWidthVal(e.target.value)}
                  placeholder="e.g. 4 ft, 3 ft"
                  className="flex-1 px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white"
                />
              </div>
            )}

            {/* Pcs */}
            {config.customPcsActive && (
              <div className="flex items-center gap-3 p-2 bg-zinc-50 rounded border border-zinc-200">
                <span className="text-xs font-semibold text-zinc-700 w-20">Pcs / Sheet:</span>
                <input
                  type="text"
                  value={customPcsVal}
                  onChange={(e) => setCustomPcsVal(e.target.value)}
                  placeholder="e.g. 1"
                  className="flex-1 px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white"
                />
              </div>
            )}

            {/* Dozen */}
            {config.customDozenActive && (
              <div className="flex items-center gap-3 p-2 bg-zinc-50 rounded border border-zinc-200">
                <span className="text-xs font-semibold text-zinc-700 w-20">Dozen:</span>
                <input
                  type="text"
                  value={customDozenVal}
                  onChange={(e) => setCustomDozenVal(e.target.value)}
                  placeholder="e.g. 12 pcs / pack"
                  className="flex-1 px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white"
                />
              </div>
            )}

            {/* Sqft / Kg */}
            {config.customSqftKgActive && (
              <div className="flex items-center gap-3 p-2 bg-zinc-50 rounded border border-zinc-200">
                <span className="text-xs font-semibold text-zinc-700 w-20">Sqft/kg:</span>
                <input
                  type="text"
                  value={customSqftKgVal}
                  onChange={(e) => setCustomSqftKgVal(e.target.value)}
                  placeholder="e.g. 32 sq.ft"
                  className="flex-1 px-2.5 py-1 text-xs border border-zinc-300 rounded bg-white"
                />
              </div>
            )}
          </div>
        </div>

        {/* Card 3: GST Details */}
        <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
            <h3 className="font-bold text-xs text-[#420f48]">GST Details</h3>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-zinc-700">Is GST Applicable?</span>
              <button
                type="button"
                onClick={() => setIsGstApplicable(!isGstApplicable)}
                className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                  isGstApplicable ? 'bg-[#420f48]' : 'bg-zinc-300'
                }`}
              >
                <div
                  className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                    isGstApplicable ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {isGstApplicable && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div>
                <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                  GST Rate (%)
                </label>
                <select
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48] bg-white"
                >
                  <option value="0">0%</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18% (Standard for Plywood/Hardware)</option>
                  <option value="28">28%</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                  HSN Code
                </label>
                <input
                  type="text"
                  value={hsnCode}
                  onChange={(e) => setHsnCode(e.target.value)}
                  placeholder="e.g. 4412 (Plywood), 8302 (Hinges)"
                  className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                />
              </div>

              <div className="flex items-center gap-2 pt-6">
                <input
                  type="checkbox"
                  id="rcm"
                  checked={isRcmApplicable}
                  onChange={(e) => setIsRcmApplicable(e.target.checked)}
                  className="rounded text-[#420f48] focus:ring-0 cursor-pointer"
                />
                <label htmlFor="rcm" className="text-xs text-zinc-700 cursor-pointer select-none">
                  Reverse Charge (RCM Applicable)
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Card 4: Pricing Details */}
        <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs space-y-4">
          <h3 className="font-bold text-xs text-[#420f48] border-b border-zinc-200 pb-2">
            Pricing Details
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-4 bg-zinc-50/50 rounded-lg border border-zinc-200 space-y-3">
              <span className="font-bold text-xs text-zinc-800 block border-b pb-1">
                Sale Information
              </span>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    MRP (₹)
                  </label>
                  <input
                    type="number"
                    value={mrp}
                    onChange={(e) => setMrp(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Discount on MRP (%)
                  </label>
                  <input
                    type="number"
                    value={discountOnMrp}
                    onChange={(e) => setDiscountOnMrp(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-[#420f48] block mb-1">
                    Rate per Sq.Ft. / Sec. UOM (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={secondaryUomPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSecondaryUomPrice(val);
                      const rateSqft = parseFloat(val) || 0;
                      const sqft = unitConversion.factor;
                      const piecePrice = parseFloat((rateSqft * sqft).toFixed(rateDecimalPlaces));
                      setPrimaryUomPrice(val ? String(piecePrice) : '');
                      if (!mrp || parseFloat(mrp) === 0) {
                        setMrp(val ? String(piecePrice) : '');
                      }
                    }}
                    placeholder="e.g. 85.00 / Sq.Ft"
                    className="w-full px-2.5 py-1.5 text-xs border border-purple-300 rounded bg-purple-50/40 font-semibold text-[#420f48] focus:outline-none focus:border-[#420f48]"
                  />
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">
                    {conversionMode === 'door_inch'
                      ? `Size: ${doorLengthInches}″×${doorWidthInches}″ (÷144) = ${conversionSecondaryQty.toFixed(decimalPlaces)} Sq.Ft`
                      : conversionMode === 'ply_ft'
                      ? `Size: ${plyLengthFeet}′×${plyWidthFeet}′ = ${conversionSecondaryQty.toFixed(decimalPlaces)} Sq.Ft`
                      : conversionLabel}
                  </span>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Price of Quantity / Piece (₹)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      value={primaryUomPrice}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPrimaryUomPrice(val);
                        const piecePrice = parseFloat(val) || 0;
                        const sqft = unitConversion.factor;
                        const rateSqft = parseFloat((piecePrice / sqft).toFixed(rateDecimalPlaces));
                        setSecondaryUomPrice(val ? String(rateSqft) : '');
                      }}
                      placeholder="0.00"
                      className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded bg-white font-semibold"
                    />
                    <select
                      value={primaryPriceWithGst ? 'with' : 'without'}
                      onChange={(e) => setPrimaryPriceWithGst(e.target.value === 'with')}
                      className="px-1.5 py-1.5 text-[11px] border border-zinc-300 rounded bg-white shrink-0"
                    >
                      <option value="without">Ex. GST</option>
                      <option value="with">Inc. GST</option>
                    </select>
                  </div>
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">
                    Formula: Sq.Ft × Rate/Sq.Ft
                  </span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                  Income Ledger <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={incomeLedger}
                  onChange={(e) => setIncomeLedger(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded bg-white"
                />
              </div>
            </div>

            <div className="p-4 bg-zinc-50/50 rounded-lg border border-zinc-200 space-y-3">
              <span className="font-bold text-xs text-zinc-800 block border-b pb-1">
                Purchase Information
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-[#420f48] block mb-1">
                    Purchase Rate per Sq.Ft. / Sec. UOM (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={purchaseSecondaryUomPrice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPurchaseSecondaryUomPrice(val);
                      const rateSqft = parseFloat(val) || 0;
                      const sqft = unitConversion.factor;
                      const piecePrice = parseFloat((rateSqft * sqft).toFixed(rateDecimalPlaces));
                      setPurchasePrice(val ? String(piecePrice) : '');
                    }}
                    placeholder="e.g. 70.00 / Sq.Ft"
                    className="w-full px-2.5 py-1.5 text-xs border border-purple-300 rounded bg-purple-50/40 font-semibold text-[#420f48] focus:outline-none focus:border-[#420f48]"
                  />
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">
                    {conversionMode === 'door_inch'
                      ? `Size: ${doorLengthInches}″×${doorWidthInches}″ (÷144) = ${conversionSecondaryQty.toFixed(decimalPlaces)} Sq.Ft`
                      : conversionMode === 'ply_ft'
                      ? `Size: ${plyLengthFeet}′×${plyWidthFeet}′ = ${conversionSecondaryQty.toFixed(decimalPlaces)} Sq.Ft`
                      : conversionLabel}
                  </span>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                    Purchase Price of Quantity / Piece (₹)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      value={purchasePrice}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPurchasePrice(val);
                        const piecePrice = parseFloat(val) || 0;
                        const sqft = unitConversion.factor;
                        const rateSqft = parseFloat((piecePrice / sqft).toFixed(rateDecimalPlaces));
                        setPurchaseSecondaryUomPrice(val ? String(rateSqft) : '');
                      }}
                      placeholder="0.00"
                      className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded bg-white font-semibold"
                    />
                    <select
                      value={purchasePriceWithGst ? 'with' : 'without'}
                      onChange={(e) => setPurchasePriceWithGst(e.target.value === 'with')}
                      className="px-1.5 py-1.5 text-[11px] border border-zinc-300 rounded bg-white shrink-0"
                    >
                      <option value="without">Ex. GST</option>
                      <option value="with">Inc. GST</option>
                    </select>
                  </div>
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">
                    Formula: Sq.Ft × Rate/Sq.Ft
                  </span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                  Expense Ledger <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={expenseLedger}
                  onChange={(e) => setExpenseLedger(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-zinc-300 rounded bg-white"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 5: Opening Stock Details */}
        <div className="bg-white p-5 rounded-md border border-zinc-200 shadow-xs space-y-3">
          <h3 className="font-bold text-xs text-[#420f48] border-b border-zinc-200 pb-2">
            Opening Stock Details
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                Opening Quantity
              </label>
              <input
                type="number"
                value={openingStockQty}
                onChange={(e) => setOpeningStockQty(e.target.value)}
                placeholder="0"
                className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-zinc-700 block mb-1">
                Opening Rate (₹)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={openingStockRate}
                  onChange={(e) => setOpeningStockRate(e.target.value)}
                  placeholder="0.00"
                  className="flex-1 px-3 py-1.5 text-xs border border-zinc-300 rounded"
                />
                <select
                  value={openingStockWithGst ? 'with' : 'without'}
                  onChange={(e) => setOpeningStockWithGst(e.target.value === 'with')}
                  className="px-2 py-1.5 text-xs border border-zinc-300 rounded bg-white"
                >
                  <option value="without">Without GST</option>
                  <option value="with">With GST</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(false)}
            className="px-6 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold text-xs shadow-xs disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit(true)}
            className="px-6 py-2 bg-[#55165c] hover:bg-[#420f48] text-white rounded font-semibold text-xs shadow-xs disabled:opacity-50"
          >
            Save & New
          </button>
          <Link
            href={returnUrl || '/company/item-master'}
            className="px-5 py-2 text-xs border border-zinc-300 hover:bg-zinc-100 rounded text-zinc-700 font-medium"
          >
            Back
          </Link>
        </div>
      </div>

      {/* Item Configuration Slide-Over Drawer (Replicating Screenshot 1) */}
      {showConfigDrawer && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-black/40 flex justify-end">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col border-l border-zinc-200 animate-in slide-in-from-right duration-200">
            {/* Drawer Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 bg-white">
              <h3 className="font-bold text-sm text-[#420f48]">Item Configuration</h3>
              <button
                onClick={() => setShowConfigDrawer(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* Configuration Toggles */}
              <div className="space-y-3 border-b border-zinc-200 pb-4">
                {[
                  { label: 'Alias Name For Item', key: 'aliasNameEnabled' },
                  { label: 'Auto Generate Barcode / SKU', key: 'autoBarcodeEnabled' },
                  { label: 'Brand', key: 'brandEnabled' },
                  { label: 'Print Alternate Item Name', key: 'printAltNameEnabled' },
                  { label: 'Slabwise Price', key: 'slabwisePriceEnabled' },
                  { label: 'Scheme', key: 'schemeEnabled' },
                  { label: 'Third Unit', key: 'thirdUnitEnabled' },
                ].map(({ label, key }) => (
                  <div key={key} className="flex items-center justify-between">
                    <span className="text-zinc-700 font-medium">{label}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((prev: any) => ({ ...prev, [key]: !prev[key] }))
                      }
                      className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                        (config as any)[key] ? 'bg-[#420f48]' : 'bg-zinc-300'
                      }`}
                    >
                      <div
                        className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                          (config as any)[key] ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>

              {/* Unit of Measurement Defaults */}
              <div className="space-y-3 border-b border-zinc-200 pb-4">
                <h4 className="font-bold text-zinc-800">Unit of Measurement</h4>
                <div>
                  <label className="text-[11px] text-zinc-600 block mb-1">
                    Default Primary Unit of Measurement
                  </label>
                  <select
                    value={config.defaultPrimaryUom}
                    onChange={(e) =>
                      setConfig({ ...config, defaultPrimaryUom: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded bg-white"
                  >
                    <option value="SQF-SQUARE FEET">SQF-SQUARE FEET</option>
                    <option value="PCS-PIECES">PCS-PIECES</option>
                    <option value="BOX-BOXES">BOX-BOXES</option>
                    <option value="KGS-KILOGRAMS">KGS-KILOGRAMS</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-zinc-600 block mb-1">
                    Default Secondary Unit of Measurement
                  </label>
                  <select
                    value={config.defaultSecondaryUom}
                    onChange={(e) =>
                      setConfig({ ...config, defaultSecondaryUom: e.target.value })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded bg-white"
                  >
                    <option value="">Default Secondary Unit of Measurement</option>
                    <option value="PCS-PIECES">PCS-PIECES</option>
                    <option value="SQF-SQUARE FEET">SQF-SQUARE FEET</option>
                  </select>
                </div>
              </div>

              {/* Decimal Precision Settings */}
              <div className="space-y-3 border-b border-zinc-200 pb-4">
                <h4 className="font-bold text-zinc-800 flex items-center gap-1.5 text-xs text-[#420f48]">
                  <Calculator size={13} />
                  <span>Decimal Places Precision</span>
                </h4>
                <div>
                  <label className="text-[11px] text-zinc-600 block mb-1">
                    Quantity / SQF Decimal Places
                  </label>
                  <select
                    value={config.decimalPlaces ?? 2}
                    onChange={(e) =>
                      setConfig({ ...config, decimalPlaces: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded bg-white font-medium"
                  >
                    <option value={0}>0 Decimals (e.g. 18)</option>
                    <option value={1}>1 Decimal (e.g. 17.8)</option>
                    <option value={2}>2 Decimals (Standard: e.g. 17.78)</option>
                    <option value={3}>3 Decimals (e.g. 17.778)</option>
                    <option value={4}>4 Decimals (e.g. 17.7778)</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-zinc-600 block mb-1">
                    Rate / Pricing Decimal Places
                  </label>
                  <select
                    value={config.rateDecimalPlaces ?? 2}
                    onChange={(e) =>
                      setConfig({ ...config, rateDecimalPlaces: Number(e.target.value) })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-zinc-300 rounded bg-white font-medium"
                  >
                    <option value={2}>2 Decimals (Standard: e.g. ₹85.00)</option>
                    <option value={3}>3 Decimals (e.g. ₹85.000)</option>
                    <option value={4}>4 Decimals (e.g. ₹85.0000)</option>
                  </select>
                </div>
              </div>

              {/* Default GST Toggle */}
              <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
                <span className="text-zinc-700 font-medium">Default GST Applicable?</span>
                <button
                  type="button"
                  onClick={() =>
                    setConfig({
                      ...config,
                      defaultGstApplicable: !config.defaultGstApplicable,
                    })
                  }
                  className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                    config.defaultGstApplicable ? 'bg-[#420f48]' : 'bg-zinc-300'
                  }`}
                >
                  <div
                    className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                      config.defaultGstApplicable ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Custom Field List (Exact replica of Screenshot 1) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-zinc-800">Custom Field</span>
                  <button
                    type="button"
                    onClick={() => alert('Custom fields (length, width, pcs, etc.) can be toggled in the list below')}
                    className="flex items-center gap-1 px-2.5 py-1 bg-[#420f48] text-white rounded text-[11px] font-semibold hover:bg-[#52135a]"
                  >
                    <span>ADD</span> <Plus size={12} />
                  </button>
                </div>

                <div className="space-y-2">
                  {[
                    { name: 'length', key: 'customLengthActive' },
                    { name: 'width', key: 'customWidthActive' },
                    { name: 'pcs', key: 'customPcsActive' },
                    { name: 'Sqft/kg', key: 'customSqftKgActive' },
                    { name: 'Dozen', key: 'customDozenActive' },
                  ].map(({ name, key }) => (
                    <div
                      key={name}
                      className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200"
                    >
                      <div className="flex items-center gap-2">
                        <GripVertical size={14} className="text-zinc-400 cursor-grab" />
                        <span className="font-medium text-zinc-700">{name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" className="text-zinc-400 hover:text-zinc-700">
                          <Edit3 size={13} />
                        </button>
                        <button type="button" className="text-rose-500 hover:text-rose-700">
                          <Trash2 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev: any) => ({ ...prev, [key]: !prev[key] }))
                          }
                          className={`w-9 h-5 flex items-center rounded-full p-0.5 transition-colors ${
                            (config as any)[key] ? 'bg-[#420f48]' : 'bg-zinc-300'
                          }`}
                        >
                          <div
                            className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${
                              (config as any)[key] ? 'translate-x-4' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  ))}

                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700 pl-6">Quantity</span>
                    <Calculator size={14} className="text-zinc-400" />
                  </div>
                  <div className="flex items-center justify-between p-2 rounded bg-zinc-50 border border-zinc-200">
                    <span className="font-medium text-zinc-700 pl-6">Unit Price</span>
                    <Calculator size={14} className="text-zinc-400" />
                  </div>
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-zinc-200 bg-zinc-50 flex justify-end">
              <button
                type="button"
                onClick={handleSaveConfig}
                className="px-6 py-2 bg-[#420f48] hover:bg-[#52135a] text-white rounded font-semibold text-xs shadow-xs"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Group Modal */}
      {showAddGroupModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <h3 className="font-bold text-sm text-[#420f48]">Add Item Category</h3>
              <button
                type="button"
                onClick={() => setShowAddGroupModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="text-xs font-semibold text-zinc-700 block mb-1">
                Category Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g. Fevicol, Hardware, Plywood"
                className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddGroupModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingGroup || !newGroupName.trim()}
                onClick={handleAddGroup}
                className="px-4 py-1.5 text-xs bg-[#420f48] text-white rounded font-semibold hover:bg-[#52135a] disabled:opacity-50"
              >
                {savingGroup ? 'Saving...' : 'Add Category'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Unit Modal */}
      {showAddUomModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl border border-zinc-200 w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <h3 className="font-bold text-sm text-[#420f48]">Add Unit of Measurement</h3>
              <button
                type="button"
                onClick={() => setShowAddUomModal(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Unit Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newUomName}
                  onChange={(e) => setNewUomName(e.target.value)}
                  placeholder="e.g. BOTTLES, PIECES"
                  className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  UQC (GST Code) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newUomUqc}
                  onChange={(e) => setNewUomUqc(e.target.value)}
                  placeholder="e.g. BTL, PCS"
                  className="w-full px-3 py-2 text-xs border border-zinc-300 rounded focus:outline-none focus:border-[#420f48]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddUomModal(false)}
                className="px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 rounded"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingUom || !newUomName.trim() || !newUomUqc.trim()}
                onClick={handleAddUom}
                className="px-4 py-1.5 text-xs bg-[#420f48] text-white rounded font-semibold hover:bg-[#52135a] disabled:opacity-50"
              >
                {savingUom ? 'Saving...' : 'Add Unit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
