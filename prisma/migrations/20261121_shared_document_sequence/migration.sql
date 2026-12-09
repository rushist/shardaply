CREATE TABLE IF NOT EXISTS "DocumentSequence" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'sales-challan',
    "lastNumber" INTEGER NOT NULL DEFAULT 0
);

INSERT INTO "DocumentSequence" ("id", "lastNumber")
SELECT 'sales-challan', COALESCE(MAX(CAST("number" AS INTEGER)), 0)
FROM (
    SELECT "invoiceNumber" AS "number" FROM "SaleInvoice"
    UNION ALL
    SELECT "challanNumber" AS "number" FROM "DeliveryChallan"
)
WHERE "number" <> '' AND "number" NOT GLOB '*[^0-9]*'
ON CONFLICT ("id") DO UPDATE SET
    "lastNumber" = MAX("DocumentSequence"."lastNumber", excluded."lastNumber");
