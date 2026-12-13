-- CreateTable
CREATE TABLE "stock_snapshot" (
    "sku" TEXT NOT NULL PRIMARY KEY,
    "product_name" TEXT NOT NULL,
    "current_stock" INTEGER NOT NULL,
    "reorder_point" INTEGER NOT NULL,
    "last_updated_at" DATETIME NOT NULL
);
