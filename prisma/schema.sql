-- SQLite schema for Shri Sharda Traders ERP.
-- Exported from the application database on 2026-11-21.
-- Prisma generates cuid() IDs and maintains @updatedAt timestamps in application code.

CREATE TABLE "AccountGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "parentGroupId" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AccountGroup_parentGroupId_fkey" FOREIGN KEY ("parentGroupId") REFERENCES "AccountGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "Company" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL DEFAULT 'Shri Sharda Traders',
    "phone" TEXT NOT NULL DEFAULT '9372722722 / 9270702121',
    "financialYear" TEXT NOT NULL DEFAULT '2026 - 27',
    "address" TEXT DEFAULT 'Near Sharda Vijay Saw Mill, Opposite Agrawal Bhavan, Nandurbar 425412',
    "gstin" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "CreditNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "creditNoteNumber" TEXT NOT NULL,
    "creditNoteDate" TEXT NOT NULL,
    "partyName" TEXT NOT NULL,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "roundOff" REAL NOT NULL DEFAULT 0.0,
    "invoiceAmount" REAL NOT NULL DEFAULT 0.0,
    "dueAmount" REAL NOT NULL DEFAULT 0.0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "DebitNote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "debitNoteNumber" TEXT NOT NULL,
    "debitNoteDate" TEXT NOT NULL,
    "partyName" TEXT NOT NULL,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "roundOff" REAL NOT NULL DEFAULT 0.0,
    "invoiceAmount" REAL NOT NULL DEFAULT 0.0,
    "dueAmount" REAL NOT NULL DEFAULT 0.0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "DeliveryChallan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "challanNumber" TEXT NOT NULL,
    "challanDate" TEXT NOT NULL,
    "partyName" TEXT NOT NULL,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "totalAmount" REAL NOT NULL DEFAULT 0.0,
    "status" TEXT NOT NULL DEFAULT 'Dispatched',
    "itemsJson" TEXT,
    "invoiceNumber" TEXT,
    "billingStatus" TEXT NOT NULL DEFAULT 'Unbilled',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "DocumentSequence" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'sales-challan',
    "lastNumber" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE "EstimateQuote" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT,
    "partyName" TEXT NOT NULL,
    "gstin" TEXT,
    "documentNumber" TEXT NOT NULL,
    "documentDate" TEXT NOT NULL,
    "validFor" TEXT,
    "billingAddress" TEXT,
    "shippingAddress" TEXT,
    "creditPeriod" TEXT,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "cess" REAL NOT NULL DEFAULT 0.0,
    "roundOff" REAL NOT NULL DEFAULT 0.0,
    "totalAmount" REAL NOT NULL DEFAULT 0.0,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "user" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
, "invoiceTime" TEXT, "itemsJson" TEXT, "termsConditions" TEXT);

CREATE TABLE "Item" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "itemType" TEXT NOT NULL DEFAULT 'Goods',
    "useInOtherCompanies" BOOLEAN NOT NULL DEFAULT false,
    "primaryUomId" TEXT NOT NULL,
    "secondaryUom" TEXT,
    "decimalPlaces" INTEGER NOT NULL DEFAULT 2,
    "barcode" TEXT,
    "description" TEXT,
    "isDescriptionSame" BOOLEAN NOT NULL DEFAULT false,
    "mainImage" TEXT,
    "hasReorderLevel" BOOLEAN NOT NULL DEFAULT false,
    "reorderLevel" REAL,
    "customLengthEnabled" BOOLEAN NOT NULL DEFAULT false,
    "customLengthType" TEXT,
    "customLengthDefault" TEXT,
    "customWidthEnabled" BOOLEAN NOT NULL DEFAULT false,
    "customWidthType" TEXT,
    "customWidthDefault" TEXT,
    "customPcsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "customPcsType" TEXT,
    "customPcsDefault" TEXT,
    "customDozenEnabled" BOOLEAN NOT NULL DEFAULT false,
    "customDozenType" TEXT,
    "customDozenDefault" TEXT,
    "isGstApplicable" BOOLEAN NOT NULL DEFAULT false,
    "isRcmApplicable" BOOLEAN NOT NULL DEFAULT false,
    "gstRate" REAL NOT NULL DEFAULT 0.0,
    "gstCessRate" REAL NOT NULL DEFAULT 0.0,
    "hsnCode" TEXT,
    "mrp" REAL NOT NULL DEFAULT 0.0,
    "discountOnMrp" REAL NOT NULL DEFAULT 0.0,
    "primaryUomPrice" REAL NOT NULL DEFAULT 0.0,
    "primaryUomPriceWithGst" BOOLEAN NOT NULL DEFAULT false,
    "discount" REAL NOT NULL DEFAULT 0.0,
    "incomeLedger" TEXT DEFAULT 'Sale',
    "incomeUom" TEXT,
    "secondaryUomPrice" REAL NOT NULL DEFAULT 0.0,
    "purchasePrice" REAL NOT NULL DEFAULT 0.0,
    "purchasePriceWithGst" BOOLEAN NOT NULL DEFAULT false,
    "expenseLedger" TEXT DEFAULT 'Purchase',
    "purchaseDiscount" REAL NOT NULL DEFAULT 0.0,
    "expenseUom" TEXT,
    "rateDecimalPlaces" INTEGER NOT NULL DEFAULT 2,
    "openingStockQty" REAL NOT NULL DEFAULT 0.0,
    "openingStockUnit" TEXT,
    "openingStockRate" REAL NOT NULL DEFAULT 0.0,
    "openingStockRateWithGst" BOOLEAN NOT NULL DEFAULT false,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL, "conversionRate" REAL DEFAULT 1.0, "conversionSecondaryQty" REAL DEFAULT 1.0, "purchaseSecondaryPrice" REAL DEFAULT 0.0,
    CONSTRAINT "Item_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ItemGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Item_primaryUomId_fkey" FOREIGN KEY ("primaryUomId") REFERENCES "UnitOfMeasurement" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "ItemConfiguration" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default-config',
    "aliasNameEnabled" BOOLEAN NOT NULL DEFAULT false,
    "autoBarcodeEnabled" BOOLEAN NOT NULL DEFAULT false,
    "brandEnabled" BOOLEAN NOT NULL DEFAULT false,
    "printAltNameEnabled" BOOLEAN NOT NULL DEFAULT false,
    "slabwisePriceEnabled" BOOLEAN NOT NULL DEFAULT false,
    "schemeEnabled" BOOLEAN NOT NULL DEFAULT false,
    "thirdUnitEnabled" BOOLEAN NOT NULL DEFAULT false,
    "defaultPrimaryUom" TEXT NOT NULL DEFAULT 'SQF-SQUARE FEET',
    "defaultSecondaryUom" TEXT,
    "defaultGstApplicable" BOOLEAN NOT NULL DEFAULT false,
    "customLengthActive" BOOLEAN NOT NULL DEFAULT true,
    "customWidthActive" BOOLEAN NOT NULL DEFAULT true,
    "customPcsActive" BOOLEAN NOT NULL DEFAULT true,
    "customSqftKgActive" BOOLEAN NOT NULL DEFAULT false,
    "customDozenActive" BOOLEAN NOT NULL DEFAULT true,
    "decimalPlaces" INTEGER NOT NULL DEFAULT 2,
    "rateDecimalPlaces" INTEGER NOT NULL DEFAULT 2,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "ItemGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "parentGroupId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ItemGroup_parentGroupId_fkey" FOREIGN KEY ("parentGroupId") REFERENCES "ItemGroup" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "Ledger" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "gstin" TEXT,
    "pan" TEXT,
    "openingBalance" REAL NOT NULL DEFAULT 0.0,
    "openingBalanceType" TEXT NOT NULL DEFAULT 'Dr',
    "closingBalance" REAL NOT NULL DEFAULT 0.0,
    "closingBalanceType" TEXT NOT NULL DEFAULT 'Dr',
    "status" BOOLEAN NOT NULL DEFAULT true,
    "useInOtherCompanies" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL, "address" TEXT, "phone" TEXT,
    CONSTRAINT "Ledger_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "AccountGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "PurchaseInvoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceNumber" TEXT NOT NULL,
    "invoiceDate" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "roundOff" REAL NOT NULL DEFAULT 0.0,
    "invoiceAmount" REAL NOT NULL DEFAULT 0.0,
    "dueAmount" REAL NOT NULL DEFAULT 0.0,
    "paymentStatus" TEXT NOT NULL DEFAULT 'Unpaid',
    "itemsJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "PurchaseOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderNumber" TEXT NOT NULL,
    "orderDate" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "totalAmount" REAL NOT NULL DEFAULT 0.0,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "PurchaseReturn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "returnNumber" TEXT NOT NULL,
    "returnDate" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "totalAmount" REAL NOT NULL DEFAULT 0.0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "SaleInvoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceNumber" TEXT NOT NULL,
    "invoiceDate" TEXT NOT NULL,
    "partyName" TEXT NOT NULL DEFAULT 'Counter Sales',
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "roundOff" REAL NOT NULL DEFAULT 0.0,
    "invoiceAmount" REAL NOT NULL DEFAULT 0.0,
    "paidAmount" REAL NOT NULL DEFAULT 0.0,
    "dueAmount" REAL NOT NULL DEFAULT 0.0,
    "paymentStatus" TEXT NOT NULL DEFAULT 'Unpaid',
    "paymentMode" TEXT,
    "upiId" TEXT,
    "transactionId" TEXT,
    "invoiceTime" TEXT,
    "itemsJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
, "paymentsJson" TEXT);

CREATE TABLE "SaleReturn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceNumber" TEXT NOT NULL,
    "invoiceDate" TEXT NOT NULL,
    "partyName" TEXT NOT NULL,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "roundOff" REAL NOT NULL DEFAULT 0.0,
    "invoiceAmount" REAL NOT NULL DEFAULT 0.0,
    "dueAmount" REAL NOT NULL DEFAULT 0.0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "SalesOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderNumber" TEXT NOT NULL,
    "orderDate" TEXT NOT NULL,
    "partyName" TEXT NOT NULL,
    "taxableValue" REAL NOT NULL DEFAULT 0.0,
    "cgst" REAL NOT NULL DEFAULT 0.0,
    "sgst" REAL NOT NULL DEFAULT 0.0,
    "igst" REAL NOT NULL DEFAULT 0.0,
    "totalAmount" REAL NOT NULL DEFAULT 0.0,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "UnitOfMeasurement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "uqc" TEXT NOT NULL,
    "forGst" TEXT DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "email" TEXT,
    "password" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Administrator',
    "role" TEXT NOT NULL DEFAULT 'Super Admin',
    "phone" TEXT DEFAULT '+91 9184013596',
    "status" TEXT NOT NULL DEFAULT 'Active',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE UNIQUE INDEX "AccountGroup_name_key" ON "AccountGroup"("name");

CREATE UNIQUE INDEX "CreditNote_creditNoteNumber_key" ON "CreditNote"("creditNoteNumber");

CREATE UNIQUE INDEX "DebitNote_debitNoteNumber_key" ON "DebitNote"("debitNoteNumber");

CREATE UNIQUE INDEX "DeliveryChallan_challanNumber_key" ON "DeliveryChallan"("challanNumber");

CREATE UNIQUE INDEX "EstimateQuote_documentNumber_key" ON "EstimateQuote"("documentNumber");

CREATE UNIQUE INDEX "ItemGroup_name_key" ON "ItemGroup"("name");

CREATE UNIQUE INDEX "Ledger_name_key" ON "Ledger"("name");

CREATE UNIQUE INDEX "PurchaseInvoice_invoiceNumber_key" ON "PurchaseInvoice"("invoiceNumber");

CREATE UNIQUE INDEX "PurchaseOrder_orderNumber_key" ON "PurchaseOrder"("orderNumber");

CREATE UNIQUE INDEX "PurchaseReturn_returnNumber_key" ON "PurchaseReturn"("returnNumber");

CREATE UNIQUE INDEX "SaleInvoice_invoiceNumber_key" ON "SaleInvoice"("invoiceNumber");

CREATE UNIQUE INDEX "SaleReturn_invoiceNumber_key" ON "SaleReturn"("invoiceNumber");

CREATE UNIQUE INDEX "SalesOrder_orderNumber_key" ON "SalesOrder"("orderNumber");

CREATE UNIQUE INDEX "UnitOfMeasurement_name_key" ON "UnitOfMeasurement"("name");

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
