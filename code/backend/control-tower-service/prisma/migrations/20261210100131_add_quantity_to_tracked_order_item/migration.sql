-- Items saved before this migration don't know their ordered quantity: they get 1, the smallest quantity an order line can have
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_tracked_order_item" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    CONSTRAINT "tracked_order_item_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tracked_order" ("order_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_tracked_order_item" ("id", "order_id", "sku", "quantity") SELECT "id", "order_id", "sku", 1 FROM "tracked_order_item";
DROP TABLE "tracked_order_item";
ALTER TABLE "new_tracked_order_item" RENAME TO "tracked_order_item";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
