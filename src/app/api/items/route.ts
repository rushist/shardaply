import { requireApiAccess } from '@/lib/apiAuth';
import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { normalizeCatalogItemName } from '@/lib/catalogItem';

export async function GET(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const status = searchParams.get('status');

    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search } },
        { description: { contains: search } },
        { hsnCode: { contains: search } },
      ];
    }
    if (status !== null && status !== undefined && status !== '') {
      where.status = status === 'true';
    }

    const items = await prisma.item.findMany({
      where,
      include: {
        group: true,
        primaryUom: true,
      },
      orderBy: { name: 'asc' },
    });

    return NextResponse.json(items);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const access = await requireApiAccess(req);
  if (access.response) return access.response;
  try {
    const body = await req.json();
    const {
      name,
      groupId,
      primaryUomId,
      itemType = 'Goods',
      useInOtherCompanies = false,
      secondaryUom,
      conversionRate = 1.0,
      conversionSecondaryQty = 1.0,
      decimalPlaces = 2,
      barcode,
      description,
      isDescriptionSame = false,
      mainImage,
      hasReorderLevel = false,
      reorderLevel,
      customLengthEnabled = false,
      customLengthType,
      customLengthDefault,
      customWidthEnabled = false,
      customWidthType,
      customWidthDefault,
      customPcsEnabled = false,
      customPcsType,
      customPcsDefault,
      customDozenEnabled = false,
      customDozenType,
      customDozenDefault,
      isGstApplicable = false,
      isRcmApplicable = false,
      gstRate = 0.0,
      gstCessRate = 0.0,
      hsnCode,
      mrp = 0.0,
      discountOnMrp = 0.0,
      primaryUomPrice = 0.0,
      primaryUomPriceWithGst = false,
      discount = 0.0,
      incomeLedger = 'Sale',
      incomeUom,
      secondaryUomPrice = 0.0,
      purchasePrice = 0.0,
      purchasePriceWithGst = false,
      purchaseSecondaryPrice = 0.0,
      expenseLedger = 'Purchase',
      purchaseDiscount = 0.0,
      expenseUom,
      rateDecimalPlaces = 2,
      openingStockQty = 0.0,
      openingStockUnit,
      openingStockRate = 0.0,
      openingStockRateWithGst = false,
      status = true,
    } = body;

    if (typeof name !== 'string' || !name.trim()) {
      return NextResponse.json({ error: 'Item Name is required' }, { status: 400 });
    }
    if (!groupId) {
      return NextResponse.json({ error: 'Item Category (Group) is required' }, { status: 400 });
    }
    if (!primaryUomId) {
      return NextResponse.json({ error: 'Primary Unit of Measurement is required' }, { status: 400 });
    }

    const data = {
      name: name.trim(),
      groupId,
      primaryUomId,
      itemType,
      useInOtherCompanies: Boolean(useInOtherCompanies),
      secondaryUom,
      conversionRate: conversionRate !== undefined && conversionRate !== null ? Number(conversionRate) : 1.0,
      conversionSecondaryQty: conversionSecondaryQty !== undefined && conversionSecondaryQty !== null ? Number(conversionSecondaryQty) : 1.0,
      decimalPlaces: Number(decimalPlaces) || 2,
      barcode,
      description: isDescriptionSame ? name.trim() : description,
      isDescriptionSame: Boolean(isDescriptionSame),
      mainImage,
      hasReorderLevel: Boolean(hasReorderLevel),
      reorderLevel: reorderLevel ? Number(reorderLevel) : null,
      customLengthEnabled: Boolean(customLengthEnabled),
      customLengthType,
      customLengthDefault,
      customWidthEnabled: Boolean(customWidthEnabled),
      customWidthType,
      customWidthDefault,
      customPcsEnabled: Boolean(customPcsEnabled),
      customPcsType,
      customPcsDefault,
      customDozenEnabled: Boolean(customDozenEnabled),
      customDozenType,
      customDozenDefault,
      isGstApplicable: Boolean(isGstApplicable),
      isRcmApplicable: Boolean(isRcmApplicable),
      gstRate: Number(gstRate) || 0,
      gstCessRate: Number(gstCessRate) || 0,
      hsnCode,
      mrp: Number(mrp) || 0,
      discountOnMrp: Number(discountOnMrp) || 0,
      primaryUomPrice: Number(primaryUomPrice) || 0,
      primaryUomPriceWithGst: Boolean(primaryUomPriceWithGst),
      discount: Number(discount) || 0,
      incomeLedger,
      incomeUom,
      secondaryUomPrice: Number(secondaryUomPrice) || 0,
      purchasePrice: Number(purchasePrice) || 0,
      purchasePriceWithGst: Boolean(purchasePriceWithGst),
      purchaseSecondaryPrice: Number(purchaseSecondaryPrice) || 0,
      expenseLedger,
      purchaseDiscount: Number(purchaseDiscount) || 0,
      expenseUom,
      rateDecimalPlaces: Number(rateDecimalPlaces) || 2,
      openingStockQty: Number(openingStockQty) || 0,
      openingStockUnit,
      openingStockRate: Number(openingStockRate) || 0,
      openingStockRateWithGst: Boolean(openingStockRateWithGst),
      status: Boolean(status),
    };
    const include = { group: true, primaryUom: true } as const;

    if (body.preventDuplicate === true) {
      const key = normalizeCatalogItemName(data.name);
      const result = await prisma.$transaction(async (tx) => {
        const existing = await tx.item.findMany({ select: { id: true, name: true } });
        const matchingIds = existing.filter((item) => normalizeCatalogItemName(item.name) === key).map((item) => item.id);
        if (matchingIds.length) {
          const matches = await tx.item.findMany({ where: { id: { in: matchingIds } }, include });
          return { matches };
        }
        return { item: await tx.item.create({ data, include }) };
      });
      if (result.matches) {
        return NextResponse.json({
          error: 'This item name is already in Item Master. Select the existing item or choose a different name.',
          matches: result.matches,
        }, { status: 409 });
      }
      return NextResponse.json(result.item, { status: 201 });
    }

    const item = await prisma.item.create({ data, include });
    return NextResponse.json(item, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
