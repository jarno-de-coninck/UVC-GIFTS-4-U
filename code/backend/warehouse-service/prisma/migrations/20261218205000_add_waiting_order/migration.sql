-- CreateTable
CREATE TABLE "waiting_order" (
    "order_id" TEXT NOT NULL PRIMARY KEY,
    "is_priority" BOOLEAN NOT NULL,
    "occurred_at" DATETIME NOT NULL,
    "payload" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
