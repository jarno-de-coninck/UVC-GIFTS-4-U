-- AlterTable
ALTER TABLE "product" ADD COLUMN "cached_stock_level" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "product" ADD COLUMN "stock_updated_at" DATETIME;
