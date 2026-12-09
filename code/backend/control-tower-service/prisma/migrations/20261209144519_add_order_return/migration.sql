-- CreateTable
CREATE TABLE "order_return" (
    "return_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "requested_at" DATETIME NOT NULL,
    CONSTRAINT "order_return_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tracked_order" ("order_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
