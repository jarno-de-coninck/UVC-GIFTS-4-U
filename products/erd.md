# Entity Relationship Diagrams

Each microservice has its own database (TR002 / TR003), so there is one ERD per service instead of one shared database. Services link data via shared IDs over RabbitMQ (`order_id`, `sku`, `restock_order_id`). `api-gateway-service` only routes requests and has no database.

Editable draw.io source: [`products/images/erd.drawio`](/products/images/erd.drawio)

## Overview

![Overview](/products/images/erd-overview.png)

## Control Tower

![Control Tower ERD](/products/images/erd-control-tower.png)

Stores live order and stock read-models built from partner events, a 12-month event timeline (`event_id` prevents duplicate processing), normalized `PARTNER` and `USER` tables for traceability, plus partner actions and messages. `assigned_to` on `ORDER_EXCEPTION` is text, not a link to `USER`: the employee types a person or a partner, and there are no user accounts (FR023, FR031). `ORDER_EXCEPTION` links optionally (`0..1`) to `ORDER_EVENT`, and `NOTIFICATION` references its `TRACKED_ORDER` and optionally (`0..1`) the `ORDER_EXCEPTION` it is about: a lead time alert has no exception (FR028). A flag of the employee is not an exception: it sets `is_flagged` on `TRACKED_ORDER`, and its issue and responsible partner are in the `payload` of its `ORDER_EVENT` (FR017). `ORDER_RETURN` follows each return of an order from request to agreed outcome (FR007), keyed by the `return_id` of the return events. Derived flags like stock risk are calculated from `current_stock` and `reorder_point` instead of stored.

## Webshop

![Webshop ERD](/products/images/erd-webshop.png)

Handles customers (`password_hash` nullable for guest checkout), the 6-SKU catalogue with cached stock from Warehouse events, multi-item personalised orders, returns per order item, and customer notifications. Derived values like order total or out-of-stock delivery time are calculated in the service.

## Warehouse

![Warehouse ERD](/products/images/erd-warehouse.png)

Tracks stock per SKU, physical store stock, seasonal thresholds for busy periods like Christmas, priority reservations (reserved totals are derived from active `STOCK_RESERVATION` rows), restock orders to Hong Kong, and idempotent stock movements for returns.

## PRINTZ

![PRINTZ ERD](/products/images/erd-printz.png)

Manages the B2B-prioritised print queue, Control Tower reprint requests, daily print capacity (`scheduled_date` is optional until a job is scheduled), and simulated print exceptions. A print job stores the order lines of `print.requested` in `PRINT_JOB_ITEM` (one row per item) and the delivery address, which PRINTZ needs to request DHL transport to the customer. `BLANKS_DELIVERY` stores every delivery of blanks at PRINTZ (`shipment.delivered`, leg `WAREHOUSE_TO_PRINTZ`) with the print job it queued, because the delivery can arrive before its print order. `MACHINE_BREAKDOWN` stores every simulated breakdown of the printer with its reason, expected repair time and, once confirmed, `repaired_at`: while a breakdown is not repaired, no job can start or finish printing.

## DHL

![DHL ERD](/products/images/erd-dhl.png)

Tracks all three supply chain legs, return shipments, and re-deliveries by `tracking_number`. `request_id` links a shipment to the `transport.requested` it came from; a re-delivery keeps the `request_id` of the original shipment. `correlation_id` is copied from that request, so every shipment event carries the order or restock order it belongs to, also for a return, where `reference_id` is the `return_id`. Van estimates are calculated from `weight_kg` and `volume_cm3` with the `VAN_CAPACITY` table (max weight and volume per van type), international customs checks use `origin_country` and `destination_country`, and delays and failures are logged on `SHIPMENT_EVENT` with their `exception_type`, problem dimension, reason and revised delivery date.

## Hong Kong Novelty Goods

![HK Export ERD](/products/images/erd-hk-export.png)

Tracks incoming restock orders (2-week default lead time, partial deliveries via `quantity_dispatched`) and simulated dispatch delays with revised dates on `DISPATCH_EXCEPTION`.

## Outbox pattern

Each publishing service also keeps a local `OUTBOX_EVENT` table (included in `erd.drawio`) so events are not lost if RabbitMQ is temporarily down. Field and enum names will be synced with the API Message Design.
