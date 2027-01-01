-- CreateTable
CREATE TABLE "machine_breakdown" (
    "breakdown_id" TEXT NOT NULL PRIMARY KEY,
    "reason" TEXT NOT NULL,
    "delay_hours" INTEGER NOT NULL,
    "broke_down_at" DATETIME NOT NULL,
    "repaired_at" DATETIME
);

-- CreateIndex
CREATE INDEX "machine_breakdown_repaired_at_idx" ON "machine_breakdown"("repaired_at");
