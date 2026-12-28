/*
  Warnings:

  - You are about to drop the column `personalisation_asset_url` on the `print_job` table. All the data in the column will be lost.
  - You are about to drop the column `personalisation_text` on the `print_job` table. All the data in the column will be lost.
  - You are about to drop the column `personalisation_type` on the `print_job` table. All the data in the column will be lost.
  - You are about to drop the column `quantity` on the `print_job` table. All the data in the column will be lost.
  - You are about to drop the column `sku` on the `print_job` table. All the data in the column will be lost.
  - Added the required column `order_number` to the `print_job` table without a default value. This is not possible if the table is not empty.
  - Added the required column `ship_to_city` to the `print_job` table without a default value. This is not possible if the table is not empty.
  - Added the required column `ship_to_country` to the `print_job` table without a default value. This is not possible if the table is not empty.
  - Added the required column `ship_to_postal_code` to the `print_job` table without a default value. This is not possible if the table is not empty.
  - Added the required column `ship_to_street` to the `print_job` table without a default value. This is not possible if the table is not empty.

*/
-- CreateTable
CREATE TABLE "print_job_item" (
    "print_job_id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "personalisation_type" TEXT NOT NULL,
    "personalisation_text" TEXT,
    "personalisation_asset_url" TEXT,

    PRIMARY KEY ("print_job_id", "order_item_id"),
    CONSTRAINT "print_job_item_print_job_id_fkey" FOREIGN KEY ("print_job_id") REFERENCES "print_job" ("print_job_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_print_job" (
    "print_job_id" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "order_number" TEXT NOT NULL,
    "is_priority" BOOLEAN NOT NULL DEFAULT false,
    "is_reprint" BOOLEAN NOT NULL DEFAULT false,
    "action_id" TEXT,
    "ship_to_street" TEXT NOT NULL,
    "ship_to_postal_code" TEXT NOT NULL,
    "ship_to_city" TEXT NOT NULL,
    "ship_to_country" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'WAITING_FOR_BLANKS',
    "scheduled_date" DATETIME,
    "expected_ready_date" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" DATETIME,
    CONSTRAINT "print_job_scheduled_date_fkey" FOREIGN KEY ("scheduled_date") REFERENCES "daily_capacity" ("capacity_date") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_print_job" ("completed_at", "created_at", "expected_ready_date", "is_priority", "is_reprint", "order_id", "print_job_id", "scheduled_date", "status") SELECT "completed_at", "created_at", "expected_ready_date", "is_priority", "is_reprint", "order_id", "print_job_id", "scheduled_date", "status" FROM "print_job";
DROP TABLE "print_job";
ALTER TABLE "new_print_job" RENAME TO "print_job";
CREATE INDEX "print_job_order_id_idx" ON "print_job"("order_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
