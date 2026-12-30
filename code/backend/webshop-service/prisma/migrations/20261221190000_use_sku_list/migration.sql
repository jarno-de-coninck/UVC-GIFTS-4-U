-- The fixed list of 24 SKUs from products/api-message-design.md (WS-FR001): every colour and size of the six products
-- is its own SKU. The old SKUs had no colour and size, so they never matched the stock events of the warehouse.

-- Each old SKU becomes one SKU of the list. Renaming instead of deleting keeps references to it intact.
-- Its stock was not that of the new SKU, so it starts again as not reported.
UPDATE "product" SET "sku" = 'MUG-WHT-330ML-001', "cached_stock_level" = 0, "stock_updated_at" = NULL WHERE "sku" = 'MUG-001';
UPDATE "product" SET "sku" = 'TSH-WHT-M-001', "cached_stock_level" = 0, "stock_updated_at" = NULL WHERE "sku" = 'TSH-001';
UPDATE "product" SET "sku" = 'PHC-BLK-IP15-001', "cached_stock_level" = 0, "stock_updated_at" = NULL WHERE "sku" = 'PHC-001';
UPDATE "product" SET "sku" = 'CSH-WHT-40X40-001', "cached_stock_level" = 0, "stock_updated_at" = NULL WHERE "sku" = 'CSH-001';
UPDATE "product" SET "sku" = 'DUV-WHT-140X200-001', "cached_stock_level" = 0, "stock_updated_at" = NULL WHERE "sku" = 'DUV-001';
UPDATE "product" SET "sku" = 'STF-BRN-S-001', "cached_stock_level" = 0, "stock_updated_at" = NULL WHERE "sku" = 'STF-001';

-- The other colours and sizes have the name, description and price of the same product.
INSERT INTO "product" ("sku", "name", "description", "unit_price")
  SELECT "list"."sku", "name", "description", "unit_price" FROM "product"
  JOIN (SELECT 'MUG-BLK-330ML-001' AS "sku") AS "list"
  WHERE "product"."sku" = 'MUG-WHT-330ML-001';
INSERT INTO "product" ("sku", "name", "description", "unit_price")
  SELECT "list"."sku", "name", "description", "unit_price" FROM "product"
  JOIN (SELECT 'TSH-WHT-S-001' AS "sku" UNION ALL SELECT 'TSH-WHT-L-001' UNION ALL SELECT 'TSH-WHT-XL-001' UNION ALL SELECT 'TSH-BLK-S-001' UNION ALL SELECT 'TSH-BLK-M-001' UNION ALL SELECT 'TSH-BLK-L-001' UNION ALL SELECT 'TSH-BLK-XL-001') AS "list"
  WHERE "product"."sku" = 'TSH-WHT-M-001';
INSERT INTO "product" ("sku", "name", "description", "unit_price")
  SELECT "list"."sku", "name", "description", "unit_price" FROM "product"
  JOIN (SELECT 'PHC-BLK-SGS24-001' AS "sku" UNION ALL SELECT 'PHC-CLR-IP15-001' UNION ALL SELECT 'PHC-CLR-SGS24-001') AS "list"
  WHERE "product"."sku" = 'PHC-BLK-IP15-001';
INSERT INTO "product" ("sku", "name", "description", "unit_price")
  SELECT "list"."sku", "name", "description", "unit_price" FROM "product"
  JOIN (SELECT 'CSH-WHT-50X50-001' AS "sku" UNION ALL SELECT 'CSH-GRY-40X40-001' UNION ALL SELECT 'CSH-GRY-50X50-001') AS "list"
  WHERE "product"."sku" = 'CSH-WHT-40X40-001';
INSERT INTO "product" ("sku", "name", "description", "unit_price")
  SELECT "list"."sku", "name", "description", "unit_price" FROM "product"
  JOIN (SELECT 'DUV-WHT-200X220-001' AS "sku" UNION ALL SELECT 'DUV-GRY-140X200-001' UNION ALL SELECT 'DUV-GRY-200X220-001') AS "list"
  WHERE "product"."sku" = 'DUV-WHT-140X200-001';
INSERT INTO "product" ("sku", "name", "description", "unit_price")
  SELECT "list"."sku", "name", "description", "unit_price" FROM "product"
  JOIN (SELECT 'STF-BRN-M-001' AS "sku") AS "list"
  WHERE "product"."sku" = 'STF-BRN-S-001';
