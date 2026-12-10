-- The fixed catalogue of the six GIFTS-4-U products (WS-FR001), so every database has them from the start.
-- The SKUs are the ones of the warehouse's inventory.
INSERT INTO "product" ("sku", "name", "description", "unit_price") VALUES
  ('TSH-001', 'Custom T-shirt', 'A soft cotton T-shirt, printed with your own photo, text or logo.', 24.95),
  ('MUG-001', 'Photo mug', 'A ceramic mug with your own photo or text, dishwasher safe.', 14.95),
  ('STF-001', 'Stuffed animal', 'A cuddly stuffed animal with a printed shirt of your own design.', 29.95),
  ('CSH-001', 'Cushion', 'A cushion with your own photo or design, with a removable cover.', 27.95),
  ('PHC-001', 'Phone cover', 'A hard phone cover printed with your own photo, text or logo.', 19.95),
  ('DUV-001', 'Duvet cover', 'A duvet cover with your own design, including two pillowcases.', 49.95);
