# Activity Diagram: Warehouse

Activity diagrams for the future Warehouse service (`warehouse-service`), matching the [Reorder stock use case specification](../use-cases/reorder-stock.md) (`#224`).

Editable draw.io sources:
- [`products/images/activity-warehouse-process.drawio`](../images/activity-warehouse-process.drawio)
- [`products/images/activity-reorder-stock.drawio`](../images/activity-reorder-stock.drawio)

## Warehouse Process Overview

Covers the full Warehouse organisation process (per Mike's FDS update): order reservations with physical store and B2B priority, print and DHL dispatch, idempotent returns, and restocking.

![Warehouse Process Activity Diagram](../images/activity-warehouse-process.png)

## Reorder Stock (Detailed Swimlanes)

Shows the reorder stock flow across the GIFTS-4-U Employee, Warehouse service, Hong Kong Novelty Goods and DHL swimlanes, including seasonal minimums, the 2-week lead time, manual extra restock (`CT-FR018`), delays and partial deliveries.

![Reorder Stock Activity Diagram](../images/activity-reorder-stock.png)

## Key Choices

- **14-day seasonal lookahead:** Because Hong Kong delivery takes 2 weeks on average (`WH-FR009`), seasonal minimums (`WH-FR008`) are checked 14 days ahead so restock orders go out before a busy period starts.
- **Open restocks count toward the threshold:** Automatic reordering checks `quantity_available + incoming_open_restock` so we do not create duplicate restock orders while a delivery is already on the way. Manual extra restocks are always allowed on top (`CT-FR018`).
- **Outbox and idempotency:** Restock and stock events are saved to `OUTBOX_EVENT` in the same DB transaction (`WH-FR016`), and delivery/return updates check `STOCK_MOVEMENT.idempotency_key` so retries never double-count stock (`CT-NFR002`).
- **Parallel branches end with flow final:** Notification updates (like saving the ETA or showing a delay in the Control Tower) and downstream PRINTZ/DHL steps use flow final nodes (`X`) after fork bars so they do not stop the rest of the activity.
