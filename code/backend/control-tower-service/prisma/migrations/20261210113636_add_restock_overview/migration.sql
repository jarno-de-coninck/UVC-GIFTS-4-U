-- CreateTable
CREATE TABLE "restock_overview" (
    "restock_order_id" TEXT NOT NULL PRIMARY KEY,
    "sku" TEXT NOT NULL,
    "quantity_ordered" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "last_updated_at" DATETIME NOT NULL
);
