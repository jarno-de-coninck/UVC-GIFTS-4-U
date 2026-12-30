-- Adds correlation_id to shipment, so later shipment events carry the same correlation_id as shipment.registered.
-- Existing shipments get their reference_id: until now only orders and restock orders were shipped, and for those
-- the reference_id is the order_id or restock_order_id (API Message Design, Envelope).
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_shipment" (
    "shipment_id" TEXT NOT NULL PRIMARY KEY,
    "tracking_number" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "correlation_id" TEXT NOT NULL,
    "reference_type" TEXT NOT NULL,
    "reference_id" TEXT NOT NULL,
    "leg" TEXT NOT NULL,
    "is_redelivery" BOOLEAN NOT NULL DEFAULT false,
    "origin_address" TEXT NOT NULL,
    "origin_country" TEXT NOT NULL,
    "destination_address" TEXT NOT NULL,
    "destination_country" TEXT NOT NULL,
    "weight_kg" DECIMAL NOT NULL,
    "volume_cm3" DECIMAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REGISTERED',
    "expected_delivery_date" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_shipment" ("correlation_id", "created_at", "destination_address", "destination_country", "expected_delivery_date", "is_redelivery", "leg", "origin_address", "origin_country", "reference_id", "reference_type", "request_id", "shipment_id", "status", "tracking_number", "volume_cm3", "weight_kg") SELECT "reference_id", "created_at", "destination_address", "destination_country", "expected_delivery_date", "is_redelivery", "leg", "origin_address", "origin_country", "reference_id", "reference_type", "request_id", "shipment_id", "status", "tracking_number", "volume_cm3", "weight_kg" FROM "shipment";
DROP TABLE "shipment";
ALTER TABLE "new_shipment" RENAME TO "shipment";
CREATE UNIQUE INDEX "shipment_tracking_number_key" ON "shipment"("tracking_number");
CREATE INDEX "shipment_request_id_idx" ON "shipment"("request_id");
CREATE INDEX "shipment_reference_id_idx" ON "shipment"("reference_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
