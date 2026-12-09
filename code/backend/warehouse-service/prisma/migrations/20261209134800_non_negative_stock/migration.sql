-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_inventory_item" (
    "sku" TEXT NOT NULL PRIMARY KEY,
    "product_name" TEXT NOT NULL,
    "quantity_on_hand" INTEGER NOT NULL CHECK ("quantity_on_hand" >= 0),
    "default_reorder_point" INTEGER NOT NULL,
    "default_batch_size" INTEGER NOT NULL,
    "physical_store_stock" INTEGER NOT NULL CHECK ("physical_store_stock" >= 0),
    "physical_store_min_stock" INTEGER NOT NULL,
    "updated_at" DATETIME NOT NULL
);
INSERT INTO "new_inventory_item" (
    "sku",
    "product_name",
    "quantity_on_hand",
    "default_reorder_point",
    "default_batch_size",
    "physical_store_stock",
    "physical_store_min_stock",
    "updated_at"
) SELECT
    "sku",
    "product_name",
    "quantity_on_hand",
    "default_reorder_point",
    "default_batch_size",
    "physical_store_stock",
    "physical_store_min_stock",
    "updated_at"
FROM "inventory_item";
DROP TABLE "inventory_item";
ALTER TABLE "new_inventory_item" RENAME TO "inventory_item";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
