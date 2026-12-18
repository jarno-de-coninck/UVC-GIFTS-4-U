-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_notification" (
    "notification_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "exception_id" TEXT,
    "message" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "sent_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "tracked_order" ("order_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "notification_exception_id_fkey" FOREIGN KEY ("exception_id") REFERENCES "order_exception" ("exception_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- The notifications made before this migration are all about an issue, so their order is the order of that issue
INSERT INTO "new_notification" ("notification_id", "order_id", "exception_id", "message", "is_read", "sent_at")
SELECT n."notification_id", e."order_id", n."exception_id", n."message", n."is_read", n."sent_at"
FROM "notification" n JOIN "order_exception" e ON e."exception_id" = n."exception_id";
DROP TABLE "notification";
ALTER TABLE "new_notification" RENAME TO "notification";
CREATE UNIQUE INDEX "notification_exception_id_key" ON "notification"("exception_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
