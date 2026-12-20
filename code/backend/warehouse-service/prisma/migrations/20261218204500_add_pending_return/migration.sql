-- CreateTable
CREATE TABLE "pending_return" (
    "return_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "resolution" TEXT NOT NULL,
    "received_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
