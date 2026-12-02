-- CreateTable
CREATE TABLE "supplier_restock_order" (
    "restock_order_id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "quantity_ordered" INTEGER NOT NULL,
    "quantity_dispatched" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMED',
    "expected_delivery_date" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispatched_at" DATETIME
);

-- CreateTable
CREATE TABLE "dispatch_exception" (
    "exception_id" TEXT NOT NULL PRIMARY KEY,
    "restock_order_id" TEXT NOT NULL,
    "exception_type" TEXT NOT NULL DEFAULT 'DISPATCH_DELAY',
    "problem_dimension" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "revised_delivery_date" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dispatch_exception_restock_order_id_fkey" FOREIGN KEY ("restock_order_id") REFERENCES "supplier_restock_order" ("restock_order_id") ON DELETE RESTRICT ON UPDATE CASCADE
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
