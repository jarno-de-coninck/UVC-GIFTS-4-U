-- CreateTable
CREATE TABLE "shipment" (
    "shipment_id" TEXT NOT NULL PRIMARY KEY,
    "tracking_number" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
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

-- CreateTable
CREATE TABLE "shipment_event" (
    "event_id" TEXT NOT NULL PRIMARY KEY,
    "shipment_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "exception_type" TEXT,
    "problem_dimension" TEXT,
    "reason" TEXT,
    "revised_delivery_date" DATETIME,
    "occurred_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "shipment_event_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipment" ("shipment_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "van_capacity" (
    "van_type" TEXT NOT NULL PRIMARY KEY,
    "max_weight_kg" DECIMAL NOT NULL,
    "max_volume_cm3" DECIMAL NOT NULL
);

-- CreateTable
CREATE TABLE "outbox_event" (
    "event_id" TEXT NOT NULL PRIMARY KEY,
    "event_type" TEXT NOT NULL,
    "correlation_id" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "published_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "shipment_tracking_number_key" ON "shipment"("tracking_number");

-- CreateIndex
CREATE INDEX "shipment_request_id_idx" ON "shipment"("request_id");

-- CreateIndex
CREATE INDEX "shipment_reference_id_idx" ON "shipment"("reference_id");

-- CreateIndex
CREATE INDEX "shipment_event_shipment_id_idx" ON "shipment_event"("shipment_id");
