-- CreateTable
CREATE TABLE "tracked_order" (
    "order_id" TEXT NOT NULL PRIMARY KEY,
    "order_number" TEXT NOT NULL,
    "current_status" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "tracked_order_order_number_key" ON "tracked_order"("order_number");
