-- CreateTable
CREATE TABLE "partner_action" (
    "action_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT,
    "partner_id" TEXT NOT NULL,
    "action_type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "notes" TEXT NOT NULL,
    "triggered_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "partner_action_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tracked_order" ("order_id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "partner_action_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partner" ("partner_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "outbox_event" (
    "event_id" TEXT NOT NULL PRIMARY KEY,
    "event_type" TEXT NOT NULL,
    "correlation_id" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "published_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
