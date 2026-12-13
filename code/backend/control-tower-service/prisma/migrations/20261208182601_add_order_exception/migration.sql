-- CreateTable
CREATE TABLE "order_exception" (
    "exception_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "event_id" TEXT,
    "exception_type" TEXT NOT NULL,
    "follow_up_status" TEXT NOT NULL DEFAULT 'OPEN',
    "reason" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL,
    "resolved_at" DATETIME,
    CONSTRAINT "order_exception_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tracked_order" ("order_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "order_exception_event_id_key" ON "order_exception"("event_id");
