-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_tracked_order" (
    "order_id" TEXT NOT NULL PRIMARY KEY,
    "order_number" TEXT NOT NULL,
    "customer_type" TEXT NOT NULL,
    "is_priority" BOOLEAN NOT NULL DEFAULT false,
    "current_status" TEXT NOT NULL,
    "promised_delivery_date" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "is_flagged" BOOLEAN NOT NULL DEFAULT false,
    "responsible_partner_id" TEXT,
    CONSTRAINT "tracked_order_responsible_partner_id_fkey" FOREIGN KEY ("responsible_partner_id") REFERENCES "partner" ("partner_id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_tracked_order" ("current_status", "customer_type", "is_flagged", "is_priority", "last_updated_at", "notes", "order_id", "order_number", "promised_delivery_date", "responsible_partner_id") SELECT "current_status", "customer_type", "is_flagged", "is_priority", "last_updated_at", "notes", "order_id", "order_number", "promised_delivery_date", "responsible_partner_id" FROM "tracked_order";
DROP TABLE "tracked_order";
ALTER TABLE "new_tracked_order" RENAME TO "tracked_order";
CREATE UNIQUE INDEX "tracked_order_order_number_key" ON "tracked_order"("order_number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- Orders received before this migration: their order.received was sent when they were placed.
-- An order from before the event log has none, so it gets the earliest date we still know: its last update
UPDATE "tracked_order" SET "created_at" = COALESCE(
    (SELECT MIN("occurred_at") FROM "order_event" WHERE "order_event"."order_id" = "tracked_order"."order_id" AND "event_type" = 'order.received'),
    "last_updated_at"
);
