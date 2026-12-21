-- CreateTable
CREATE TABLE "warehouse_order" (
    "order_id" TEXT NOT NULL PRIMARY KEY,
    "order_number" TEXT NOT NULL,
    "is_priority" BOOLEAN NOT NULL,
    "ship_to_json" TEXT NOT NULL,
    "items_json" TEXT NOT NULL,
    "promised_delivery_date" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
