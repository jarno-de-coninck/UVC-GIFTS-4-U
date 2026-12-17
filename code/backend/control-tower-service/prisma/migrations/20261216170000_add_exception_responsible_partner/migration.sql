-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_order_exception" (
    "exception_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "event_id" TEXT,
    "exception_type" TEXT NOT NULL,
    "follow_up_status" TEXT NOT NULL DEFAULT 'OPEN',
    "reason" TEXT NOT NULL,
    "revised_delivery_date" DATETIME,
    "sku" TEXT,
    "created_at" DATETIME NOT NULL,
    "resolved_at" DATETIME,
    "responsible_partner_id" TEXT,
    CONSTRAINT "order_exception_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tracked_order" ("order_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "order_exception_responsible_partner_id_fkey" FOREIGN KEY ("responsible_partner_id") REFERENCES "partner" ("partner_id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_order_exception" ("created_at", "event_id", "exception_id", "exception_type", "follow_up_status", "order_id", "reason", "resolved_at", "revised_delivery_date", "sku") SELECT "created_at", "event_id", "exception_id", "exception_type", "follow_up_status", "order_id", "reason", "resolved_at", "revised_delivery_date", "sku" FROM "order_exception";
DROP TABLE "order_exception";
ALTER TABLE "new_order_exception" RENAME TO "order_exception";
CREATE UNIQUE INDEX "order_exception_event_id_key" ON "order_exception"("event_id");

-- The exceptions saved before get the partner that reported them, as handleException does from now on (US-CT-10),
-- so they don't all show "Unknown". Only the supply chain partners can be responsible; any other sender stays empty
UPDATE "order_exception" SET "responsible_partner_id" = (
    SELECT "order_event"."partner_id"
    FROM "order_event" JOIN "partner" ON "partner"."partner_id" = "order_event"."partner_id"
    WHERE "order_event"."event_id" = "order_exception"."event_id"
      AND "partner"."name" IN ('WAREHOUSE', 'PRINTZ', 'DHL', 'HK_EXPORT')
);

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
