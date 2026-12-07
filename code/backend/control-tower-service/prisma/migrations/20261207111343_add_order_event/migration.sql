-- CreateTable
CREATE TABLE "order_event" (
    "event_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT,
    "partner_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "occurred_at" DATETIME NOT NULL,
    CONSTRAINT "order_event_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tracked_order" ("order_id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "order_event_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partner" ("partner_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
