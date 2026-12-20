-- CreateTable
CREATE TABLE "restock_dispatch" (
    "event_id" TEXT NOT NULL PRIMARY KEY,
    "restock_order_id" TEXT NOT NULL,
    "quantity_dispatched" INTEGER NOT NULL,
    "dispatched_at" DATETIME NOT NULL,
    "delivered_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "restock_dispatch_restock_order_id_fkey" FOREIGN KEY ("restock_order_id") REFERENCES "restock_order" ("restock_order_id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "restock_dispatch_restock_order_id_delivered_at_dispatched_at_idx" ON "restock_dispatch"("restock_order_id", "delivered_at", "dispatched_at");
