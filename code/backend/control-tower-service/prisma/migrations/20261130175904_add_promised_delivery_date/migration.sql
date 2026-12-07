/*
  Warnings:

  - Added the required column `promised_delivery_date` to the `tracked_order` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_tracked_order" (
    "order_id" TEXT NOT NULL PRIMARY KEY,
    "order_number" TEXT NOT NULL,
    "customer_type" TEXT NOT NULL,
    "current_status" TEXT NOT NULL,
    "promised_delivery_date" DATETIME NOT NULL
);
INSERT INTO "new_tracked_order" ("current_status", "customer_type", "order_id", "order_number") SELECT "current_status", "customer_type", "order_id", "order_number" FROM "tracked_order";
DROP TABLE "tracked_order";
ALTER TABLE "new_tracked_order" RENAME TO "tracked_order";
CREATE UNIQUE INDEX "tracked_order_order_number_key" ON "tracked_order"("order_number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
