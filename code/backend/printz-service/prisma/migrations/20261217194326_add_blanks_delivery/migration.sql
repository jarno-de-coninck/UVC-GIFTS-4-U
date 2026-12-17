-- CreateTable
CREATE TABLE "blanks_delivery" (
    "tracking_number" TEXT NOT NULL PRIMARY KEY,
    "order_id" TEXT NOT NULL,
    "delivered_at" DATETIME NOT NULL,
    "print_job_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "blanks_delivery_print_job_id_fkey" FOREIGN KEY ("print_job_id") REFERENCES "print_job" ("print_job_id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "blanks_delivery_print_job_id_key" ON "blanks_delivery"("print_job_id");

-- CreateIndex
CREATE INDEX "blanks_delivery_order_id_idx" ON "blanks_delivery"("order_id");
