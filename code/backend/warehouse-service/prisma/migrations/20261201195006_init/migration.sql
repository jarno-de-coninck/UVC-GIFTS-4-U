-- CreateTable
CREATE TABLE "inventory_item" (
    "sku" TEXT NOT NULL PRIMARY KEY,
    "product_name" TEXT NOT NULL,
    "quantity_on_hand" INTEGER NOT NULL,
    "default_reorder_point" INTEGER NOT NULL,
    "default_batch_size" INTEGER NOT NULL,
    "physical_store_stock" INTEGER NOT NULL,
    "physical_store_min_stock" INTEGER NOT NULL,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "seasonal_threshold" (
    "threshold_id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "min_stock_level" INTEGER NOT NULL,
    "batch_size" INTEGER NOT NULL,
    "start_date" DATETIME NOT NULL,
    "end_date" DATETIME NOT NULL,
    CONSTRAINT "seasonal_threshold_sku_fkey" FOREIGN KEY ("sku") REFERENCES "inventory_item" ("sku") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_reservation" (
    "reservation_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "priority_tier" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_reservation_sku_fkey" FOREIGN KEY ("sku") REFERENCES "inventory_item" ("sku") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "restock_order" (
    "restock_order_id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "quantity_ordered" INTEGER NOT NULL,
    "quantity_received" INTEGER NOT NULL DEFAULT 0,
    "trigger_type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ORDERED',
    "expected_delivery_date" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "received_at" DATETIME,
    CONSTRAINT "restock_order_sku_fkey" FOREIGN KEY ("sku") REFERENCES "inventory_item" ("sku") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_movement" (
    "movement_id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "movement_type" TEXT NOT NULL,
    "quantity_delta" INTEGER NOT NULL,
    "reference_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_movement_sku_fkey" FOREIGN KEY ("sku") REFERENCES "inventory_item" ("sku") ON DELETE RESTRICT ON UPDATE CASCADE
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
CREATE UNIQUE INDEX "stock_movement_idempotency_key_key" ON "stock_movement"("idempotency_key");
