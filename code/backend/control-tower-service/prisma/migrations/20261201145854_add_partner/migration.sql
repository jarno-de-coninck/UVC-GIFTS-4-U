-- CreateTable
CREATE TABLE "partner" (
    "partner_id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "partner_name_key" ON "partner"("name");
