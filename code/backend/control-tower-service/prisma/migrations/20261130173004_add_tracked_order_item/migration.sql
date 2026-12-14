-- CreateTable
CREATE TABLE "tracked_order_item" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    CONSTRAINT "tracked_order_item_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tracked_order" ("order_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
