-- Van capacity table for the van estimate (DHL-FR003).
-- Reference data, not demo data: DHL cannot register a shipment without it,
-- so it is part of the migrations and every DHL database has it.
-- Volumes are the usable cargo space of a typical small, medium and large delivery van.
INSERT INTO "van_capacity" ("van_type", "max_weight_kg", "max_volume_cm3") VALUES
    ('SMALL_VAN', 750, 3500000),
    ('MEDIUM_VAN', 1200, 8000000),
    ('LARGE_VAN', 1500, 14000000);
