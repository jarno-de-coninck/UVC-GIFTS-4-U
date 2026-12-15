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
    "last_updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responsible_partner_id" TEXT,
    CONSTRAINT "tracked_order_responsible_partner_id_fkey" FOREIGN KEY ("responsible_partner_id") REFERENCES "partner" ("partner_id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_tracked_order" ("current_status", "customer_type", "last_updated_at", "order_id", "order_number", "promised_delivery_date", "responsible_partner_id") SELECT "current_status", "customer_type", "last_updated_at", "order_id", "order_number", "promised_delivery_date", "responsible_partner_id" FROM "tracked_order";
DROP TABLE "tracked_order";
ALTER TABLE "new_tracked_order" RENAME TO "tracked_order";
CREATE UNIQUE INDEX "tracked_order_order_number_key" ON "tracked_order"("order_number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- Orders received before this migration: B2B orders are priority orders, as order.received would have said
UPDATE "tracked_order" SET "is_priority" = true WHERE "customer_type" = 'B2B';
