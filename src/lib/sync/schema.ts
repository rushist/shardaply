export const syncSchemaStatements = [
  `CREATE TABLE IF NOT EXISTS erp_sync_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    initialized BOOLEAN NOT NULL DEFAULT FALSE,
    cursor BIGINT NOT NULL DEFAULT 0,
    number_floor BIGINT NOT NULL DEFAULT 0
  )`,
  `ALTER TABLE erp_sync_state ADD COLUMN IF NOT EXISTS number_floor BIGINT NOT NULL DEFAULT 0`,
  `ALTER TABLE erp_sync_state ADD COLUMN IF NOT EXISTS browser_only BOOLEAN NOT NULL DEFAULT FALSE`,
  `INSERT INTO erp_sync_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS erp_sync_devices (
    role TEXT PRIMARY KEY CHECK (role IN ('laptop', 'phone')),
    device_id TEXT NOT NULL UNIQUE,
    paired_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS erp_sync_records (
    table_name TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    deleted BOOLEAN NOT NULL DEFAULT FALSE,
    data JSONB,
    warning TEXT,
    PRIMARY KEY (table_name, entity_id)
  )`,
  `CREATE TABLE IF NOT EXISTS erp_sync_changes (
    cursor BIGINT PRIMARY KEY,
    table_name TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    record JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (table_name, entity_id, revision)
  )`,
  `CREATE TABLE IF NOT EXISTS erp_sync_operations (
    operation_id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    result JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS erp_sync_record_document_numbers ON erp_sync_records
    (table_name, (data ->> 'invoiceNumber')) WHERE deleted = FALSE`,
  // Upgrade existing deployments from retained change history, including earlier puts for deleted documents.
  `UPDATE erp_sync_state SET number_floor = GREATEST(number_floor, COALESCE((
    SELECT MAX(CASE WHEN number_text ~ '^[0-9]{1,16}$' THEN
      CASE WHEN number_text::BIGINT <= 9007199254740991 THEN number_text::BIGINT ELSE 0 END ELSE 0 END) FROM (
      SELECT CASE WHEN table_name = 'SaleInvoice' THEN record -> 'data' ->> 'invoiceNumber'
        ELSE record -> 'data' ->> 'challanNumber' END AS number_text
      FROM erp_sync_changes WHERE table_name IN ('SaleInvoice', 'DeliveryChallan')
    ) numbers
  ), 0)) WHERE id = 1`,
];
