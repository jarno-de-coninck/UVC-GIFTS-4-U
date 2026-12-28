-- An exception saved before event_id existed, or whose event was never logged, found no partner in the previous
-- migration and would show "Unknown". Every exception type is only reported by one partner, so that partner is
-- filled in. An exception whose event is in the log keeps what its event says: one from the webshop stays empty (US-CT-10 AC5)
UPDATE "order_exception" SET "responsible_partner_id" = (
    SELECT "partner_id" FROM "partner" WHERE "name" = CASE "order_exception"."exception_type"
        WHEN 'OUT_OF_STOCK' THEN 'WAREHOUSE'
        WHEN 'MACHINE_BREAKDOWN' THEN 'PRINTZ'
        WHEN 'PRINT_FAILED' THEN 'PRINTZ'
        WHEN 'DISPATCH_DELAY' THEN 'HK_EXPORT'
        ELSE 'DHL'
    END
)
WHERE "responsible_partner_id" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "order_event" WHERE "order_event"."event_id" = "order_exception"."event_id");
