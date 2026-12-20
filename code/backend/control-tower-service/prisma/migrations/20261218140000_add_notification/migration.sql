-- CreateTable
CREATE TABLE "notification" (
    "notification_id" TEXT NOT NULL PRIMARY KEY,
    "exception_id" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "sent_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_exception_id_fkey" FOREIGN KEY ("exception_id") REFERENCES "order_exception" ("exception_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "notification_exception_id_key" ON "notification"("exception_id");
