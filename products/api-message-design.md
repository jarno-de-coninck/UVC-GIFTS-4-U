# API Message Design

This document describes the messages that the services send to each other over RabbitMQ. All services use these message formats (Control Tower TR005). Field names are the same as in the [ERDs](erd.md). The REST endpoints are in the [API Specification](api-specification.md).

## Conventions

- Messages are JSON. Field names are `snake_case`, enum values are `UPPER_CASE`.
- IDs are UUIDs, except `sku` (for example `MUG-WHT-330ML-001`, see [SKUs](#skus)) and `tracking_number`.
- `timestamp` is ISO 8601 in UTC, for example `2026-11-26T14:03:00Z`. `date` is `2026-11-26`.
- `X[]` means a list of `X`.
- Message types are written as `<subject>.<action>`, for example `order.received`.

There are two kinds of messages. An **event** tells that something happened (`stock.reserved`). Any service can listen to it. A **command** asks one specific service to do something (`transport.requested` is only for DHL). The service answers with its own events.

The priority of each message comes from the requirement it is needed for. Messages with priority Could Have are only built if the matching requirement is built.

The diagrams show the structure of the messages. The fields are in the tables.

## SKUs

A SKU has the format `TYPE-COLOUR-SIZE-NUMBER`, for example `MUG-WHT-330ML-001`:

- `TYPE`: three letters for the product, for example `MUG`.
- `COLOUR`: three letters for the colour, for example `WHT`.
- `SIZE`: the size, for example `M` or `330ML`.
- `NUMBER`: three digits, starting at `001`.

Every colour and size of a product is its own SKU. All services use this fixed list (`FR001`):

| Product | Colours | Sizes | SKUs |
|---|---|---|---|
| T-shirt | White, black | S, M, L, XL | `TSH-WHT-S-001`, `TSH-WHT-M-001`, `TSH-WHT-L-001`, `TSH-WHT-XL-001`, `TSH-BLK-S-001`, `TSH-BLK-M-001`, `TSH-BLK-L-001`, `TSH-BLK-XL-001` |
| Mug | White, black | 330 ml | `MUG-WHT-330ML-001`, `MUG-BLK-330ML-001` |
| Phone cover | Black, clear | iPhone 15, Samsung Galaxy S24 | `PHC-BLK-IP15-001`, `PHC-BLK-SGS24-001`, `PHC-CLR-IP15-001`, `PHC-CLR-SGS24-001` |
| Cushion | White, grey | 40 x 40 cm, 50 x 50 cm | `CSH-WHT-40X40-001`, `CSH-WHT-50X50-001`, `CSH-GRY-40X40-001`, `CSH-GRY-50X50-001` |
| Duvet cover | White, grey | 140 x 200 cm, 200 x 220 cm | `DUV-WHT-140X200-001`, `DUV-WHT-200X220-001`, `DUV-GRY-140X200-001`, `DUV-GRY-200X220-001` |
| Stuffed animal | Brown | S, M | `STF-BRN-S-001`, `STF-BRN-M-001` |

## Envelope

Every message has the same envelope. Only `data` is different per message type.

| Field | Type | Required | Notes |
|---|---|---|---|
| `event_id` | uuid | yes | Unique ID of the message. Used to skip duplicate messages. |
| `event_type` | string | yes | For example `order.received`. Also used as routing key. |
| `event_version` | int | yes | Version of the `data` format, starts at 1. |
| `occurred_at` | timestamp | yes | When it happened. |
| `producer` | Partner | yes | The service that sent the message. |
| `correlation_id` | uuid | yes | The `order_id` or `restock_order_id` the message is about. For `restock.extra.requested`, which has neither yet, the `action_id`. |
| `causation_id` | uuid | no | The `event_id` of the message that caused this one. |
| `data` | object | yes | The content of the message, see [Messages](#messages). |

```json
{
  "event_id": "5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11",
  "event_type": "stock.reserved",
  "event_version": 1,
  "occurred_at": "2026-11-26T14:03:02Z",
  "producer": "WAREHOUSE",
  "correlation_id": "a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21",
  "causation_id": "0e9b1c44-73d2-4f0a-b6a1-9f3c2d8e7a10",
  "data": {}
}
```

## Enums

| Enum | Values |
|---|---|
| Partner | `WEBSHOP`, `WAREHOUSE`, `PRINTZ`, `DHL`, `HK_EXPORT`, `CONTROL_TOWER` |
| CustomerType | `B2B`, `B2C` |
| PersonalisationType | `PHOTO`, `TEXT`, `LOGO` |
| ProblemDimension | `QUANTITY`, `QUALITY`, `TIME` |
| TransportLeg | `SUPPLIER_TO_WAREHOUSE`, `WAREHOUSE_TO_PRINTZ`, `PRINTZ_TO_CUSTOMER`, `CUSTOMER_TO_WAREHOUSE` |
| ReferenceType | `ORDER`, `RESTOCK_ORDER`, `RETURN` |
| ReturnReason | `WRONG_PRODUCT`, `WRONG_PRINT`, `DAMAGED`, `OTHER` |
| ReturnResolution | `REPRINT`, `REPLACEMENT`, `REFUND`, `REJECTED` |
| RestockTrigger | `AUTOMATIC`, `MANUAL` |
| ExceptionType | `OUT_OF_STOCK`, `MACHINE_BREAKDOWN`, `PRINT_FAILED`, `CUSTOMS_DELAY`, `VEHICLE_SHORTAGE`, `STAFF_UNAVAILABLE`, `LOST_PACKAGE`, `FAILED_DELIVERY`, `WRONG_ADDRESS`, `DISPATCH_DELAY` |

## Shared objects

These objects are used in more than one message. The three base objects contain the fields that all messages of one type have in common. A message that "includes" a base object has all its fields plus its own.

```mermaid
classDiagram
  class Address
  class OrderLine
  class Personalisation
  class Parcel
  class ExceptionInfo
  class PrintJobBase
  class ShipmentBase
  class RestockBase
  OrderLine "1" *-- "0..1" Personalisation : personalisation
```

**Address**

| Field | Type | Required | Notes |
|---|---|---|---|
| `street` | string | yes | Street and house number |
| `postal_code` | string | yes | |
| `city` | string | yes | |
| `country` | string | yes | 2-letter code, for example `NL` |

**OrderLine**

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_item_id` | uuid | yes | |
| `sku` | string | yes | |
| `quantity` | int | yes | At least 1 |
| `personalisation` | Personalisation | no | Empty for a blank product |

**Personalisation**

| Field | Type | Required | Notes |
|---|---|---|---|
| `type` | PersonalisationType | yes | |
| `text` | string | no | Required when `type` is `TEXT` |
| `asset_url` | string | no | Required when `type` is `PHOTO` or `LOGO` |

**Parcel**

| Field | Type | Required | Notes |
|---|---|---|---|
| `weight_kg` | decimal | yes | |
| `volume_cm3` | decimal | yes | |

**ExceptionInfo**

Every message about a problem contains an `ExceptionInfo`. This way the Control Tower can show all exceptions in the same way.

| Field | Type | Required | Notes |
|---|---|---|---|
| `exception_type` | ExceptionType | yes | |
| `problem_dimension` | ProblemDimension | yes | |
| `reason` | string | yes | Shown in the Control Tower |
| `revised_date` | timestamp | no | Required for delays: the new ready or delivery date |

**PrintJobBase**

| Field | Type | Required | Notes |
|---|---|---|---|
| `print_job_id` | uuid | yes | |
| `order_id` | uuid | yes | |
| `is_reprint` | boolean | yes | |

**ShipmentBase**

| Field | Type | Required | Notes |
|---|---|---|---|
| `shipment_id` | uuid | yes | |
| `tracking_number` | string | yes | |
| `request_id` | uuid | yes | The `transport.requested` this shipment belongs to |
| `leg` | TransportLeg | yes | |
| `reference_type` | ReferenceType | yes | |
| `reference_id` | uuid | yes | `order_id`, `restock_order_id` or `return_id` |
| `is_redelivery` | boolean | yes | |

**RestockBase**

| Field | Type | Required | Notes |
|---|---|---|---|
| `restock_order_id` | uuid | yes | |
| `sku` | string | yes | |

## Message overview

The Control Tower receives every message, also the ones it does not need for a status. It saves them in the order timeline.

| Message | Kind | Sent by | Received by | Priority |
|---|---|---|---|---|
| `order.received` | event | Webshop | Warehouse, Control Tower | Must Have |
| `return.requested` | event | Webshop | Control Tower | Must Have |
| `return.resolved` | event | Webshop | Warehouse, Control Tower | Must Have |
| `stock.reserved` | event | Warehouse | Webshop, Control Tower | Must Have |
| `stock.out_of_stock` | event | Warehouse | Webshop, Control Tower | Must Have |
| `stock.level_changed` | event | Warehouse | Webshop, Control Tower | Must Have |
| `restock.ordered` | event | Warehouse | HK Export, Control Tower | Must Have |
| `restock.received` | event | Warehouse | Control Tower | Must Have |
| `return.received` | event | Warehouse | Webshop, Control Tower | Should Have |
| `print.requested` | command | Warehouse | PRINTZ, Control Tower | Must Have |
| `print.started` | event | PRINTZ | Webshop, Control Tower | Must Have |
| `print.completed` | event | PRINTZ | Control Tower | Must Have |
| `print.ready_to_ship` | event | PRINTZ | Webshop, Control Tower | Must Have |
| `print.delayed` | event | PRINTZ | Webshop, Control Tower | Must Have |
| `print.failed` | event | PRINTZ | Control Tower | Must Have |
| `transport.requested` | command | Warehouse, PRINTZ, HK Export, Webshop | DHL, Control Tower | Must Have |
| `shipment.registered` | event | DHL | Requesting service, Control Tower | Must Have |
| `shipment.picked_up` | event | DHL | Control Tower | Must Have |
| `shipment.in_transit` | event | DHL | Webshop, Control Tower | Must Have |
| `shipment.delivered` | event | DHL | Webshop, Warehouse, PRINTZ, Control Tower | Must Have |
| `shipment.delayed` | event | DHL | Webshop, Control Tower | Must Have |
| `shipment.failed` | event | DHL | Webshop, Control Tower | Must Have |
| `restock.confirmed` | event | HK Export | Warehouse, Control Tower | Must Have |
| `restock.dispatched` | event | HK Export | Warehouse, Control Tower | Must Have |
| `restock.delayed` | event | HK Export | Warehouse, Control Tower | Must Have |
| `reprint.requested` | command | Control Tower | Warehouse | Must Have |
| `shipment.redelivery.requested` | command | Control Tower | DHL | Must Have |
| `restock.extra.requested` | command | Control Tower | Warehouse | Must Have |
| `order.priority_changed` | event | Control Tower | Warehouse, PRINTZ | Should Have |
| `partner.message.sent` | command | Control Tower | Chosen partner | Could Have |
| `customer.update.requested` | command | Control Tower | Webshop | Could Have |

### Happy flow of one order

1. The webshop sends `order.received`.
2. The warehouse reserves the blanks and sends `stock.reserved`, `print.requested` and `transport.requested` (leg `WAREHOUSE_TO_PRINTZ`).
3. DHL sends `shipment.delivered` when the blanks arrive at PRINTZ. Only then can PRINTZ start printing.
4. PRINTZ sends `print.started`, `print.completed`, `transport.requested` (leg `PRINTZ_TO_CUSTOMER`) and `print.ready_to_ship`.
5. DHL sends `shipment.picked_up`, `shipment.in_transit` and `shipment.delivered`.

### Order status in the Control Tower

| Status | Set by |
|---|---|
| Order received | `order.received` |
| Stock reserved | `stock.reserved` |
| Sent to print | `print.requested` |
| Printing | `print.started` |
| Ready to ship | `print.ready_to_ship` |
| In transit | `shipment.picked_up` or `shipment.in_transit` with leg `PRINTZ_TO_CUSTOMER` |
| Delivered | `shipment.delivered` with leg `PRINTZ_TO_CUSTOMER` |

Exception messages do not change the status. They are added to the order as an exception.

## Messages

Every section starts with a diagram of the messages of that service. After that, every message has a table with its fields.

### Webshop

```mermaid
classDiagram
  class OrderReceived
  class ReturnRequested
  class ReturnResolved
  OrderReceived "1" *-- "1..*" OrderLine : items
  OrderReceived "1" *-- "1" Address : delivery_address
```

#### `order.received` (event)

Sent after the order is saved and the payment succeeded. If the payment fails, nothing is sent.

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_id` | uuid | yes | |
| `order_number` | string | yes | For example `G4U-2026-000123` |
| `customer_id` | uuid | yes | |
| `customer_type` | CustomerType | yes | |
| `company_name` | string | no | Required for B2B |
| `is_priority` | boolean | yes | True for B2B |
| `items` | OrderLine[] | yes | At least 1 |
| `delivery_address` | Address | yes | |
| `promised_delivery_date` | timestamp | yes | Order date + 6 days, later if a product is out of stock. Saved in the webshop as `ORDER.estimated_delivery_date`. |
| `placed_at` | timestamp | yes | |

```json
{
  "order_id": "a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21",
  "order_number": "G4U-2026-000123",
  "customer_id": "7c2e9a10-5b3d-4f6e-8a1c-2d4b6e8f0a12",
  "customer_type": "B2B",
  "company_name": "Bakkerij de Vries",
  "is_priority": true,
  "items": [
    {
      "order_item_id": "e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b",
      "sku": "MUG-WHT-330ML-001",
      "quantity": 25,
      "personalisation": { "type": "LOGO", "asset_url": "https://cdn.gifts4u.local/uploads/logo-123.png" }
    }
  ],
  "delivery_address": {
    "street": "Dorpsstraat 12",
    "postal_code": "1234 AB",
    "city": "Utrecht",
    "country": "NL"
  },
  "promised_delivery_date": "2026-12-02T17:00:00Z",
  "placed_at": "2026-11-26T14:03:00Z"
}
```

#### `return.requested` (event)

Sent when a customer requests a return.

| Field | Type | Required | Notes |
|---|---|---|---|
| `return_id` | uuid | yes | |
| `order_id` | uuid | yes | |
| `order_item_id` | uuid | yes | |
| `sku` | string | yes | |
| `quantity` | int | yes | |
| `reason` | ReturnReason | yes | |
| `customer_notes` | string | no | |

#### `return.resolved` (event)

Sent when the return has been assessed. If the product has to come back, the webshop also sends a `transport.requested` with leg `CUSTOMER_TO_WAREHOUSE`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `return_id` | uuid | yes | |
| `order_id` | uuid | yes | |
| `order_item_id` | uuid | yes | |
| `sku` | string | yes | |
| `quantity` | int | yes | |
| `reason` | ReturnReason | yes | |
| `resolution` | ReturnResolution | yes | |
| `requires_physical_return` | boolean | yes | |

### Warehouse

```mermaid
classDiagram
  class StockReserved
  class ReservedLine
  class StockOutOfStock
  class StockLevelChanged
  class RestockOrdered
  class RestockReceived
  class ReturnReceived
  class PrintRequested
  RestockBase <|-- RestockOrdered
  RestockBase <|-- RestockReceived
  StockReserved "1" *-- "1..*" ReservedLine : items
  StockOutOfStock "1" *-- "1" ExceptionInfo : exception
  PrintRequested "1" *-- "1..*" OrderLine : items
  PrintRequested "1" *-- "1" Address : ship_to
```

#### `stock.reserved` (event)

Sent when all products of an order are reserved.

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_id` | uuid | yes | |
| `is_priority` | boolean | yes | |
| `items` | ReservedLine[] | yes | `reservation_id`, `sku` and `quantity` per product |

#### `stock.out_of_stock` (event)

Sent once per SKU that is short. If two products are short, the Control Tower gets two notifications.

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_id` | uuid | yes | |
| `sku` | string | yes | |
| `quantity_requested` | int | yes | |
| `quantity_available` | int | yes | Can be 0 |
| `restock_order_id` | uuid | no | The open restock order for this SKU, if there is one |
| `exception` | ExceptionInfo | yes | `OUT_OF_STOCK`, dimension `QUANTITY` |

#### `stock.level_changed` (event)

Sent after every stock change. The webshop uses it to show the current stock.

| Field | Type | Required | Notes |
|---|---|---|---|
| `sku` | string | yes | |
| `product_name` | string | yes | |
| `quantity_on_hand` | int | yes | Never below 0 |
| `quantity_reserved` | int | yes | |
| `quantity_available` | int | yes | `quantity_on_hand` minus `quantity_reserved` |
| `reorder_point` | int | yes | Including a seasonal threshold |
| `physical_store_stock` | int | yes | |
| `quantity_delta` | int | yes | Positive or negative |

#### `restock.ordered` (event)

Sent when the warehouse orders new stock at Hong Kong Novelty Goods. Includes all fields of `RestockBase`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `quantity_ordered` | int | yes | |
| `trigger_type` | RestockTrigger | yes | |
| `requested_delivery_date` | timestamp | yes | Order date + 2 weeks |
| `action_id` | uuid | no | Required when `trigger_type` is `MANUAL` |

#### `restock.received` (event)

Sent when a restock delivery arrives and the stock is increased. Includes all fields of `RestockBase`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `quantity_received` | int | yes | Can be lower than ordered |
| `is_complete` | boolean | yes | False while a partial delivery is still open |

#### `return.received` (event)

Sent when a returned product is back and the stock is updated once.

| Field | Type | Required | Notes |
|---|---|---|---|
| `return_id` | uuid | yes | |
| `order_id` | uuid | yes | |
| `sku` | string | yes | |
| `quantity` | int | yes | |
| `restocked` | boolean | yes | False when the product is damaged |

#### `print.requested` (command)

Sent to PRINTZ after the stock is reserved, also for a reprint. It contains the delivery address, because PRINTZ requests the transport to the customer.

| Field | Type | Required | Notes |
|---|---|---|---|
| `print_job_id` | uuid | yes | |
| `order_id` | uuid | yes | |
| `order_number` | string | yes | |
| `is_priority` | boolean | yes | |
| `is_reprint` | boolean | yes | |
| `action_id` | uuid | no | Required when `is_reprint` is true |
| `items` | OrderLine[] | yes | |
| `ship_to` | Address | yes | |
| `required_ready_date` | timestamp | yes | |

### PRINTZ

```mermaid
classDiagram
  class PrintStarted
  class PrintCompleted
  class PrintReadyToShip
  class PrintDelayed
  class PrintFailed
  PrintJobBase <|-- PrintStarted
  PrintJobBase <|-- PrintCompleted
  PrintJobBase <|-- PrintReadyToShip
  PrintJobBase <|-- PrintDelayed
  PrintJobBase <|-- PrintFailed
  PrintReadyToShip "1" *-- "1" Parcel : parcel
  PrintDelayed "1" *-- "1" ExceptionInfo : exception
  PrintFailed "1" *-- "1" ExceptionInfo : exception
```

PRINTZ starts a print job after it received both `print.requested` and `shipment.delivered` (leg `WAREHOUSE_TO_PRINTZ`) for the order. All PRINTZ messages include all fields of `PrintJobBase`.

#### `print.started` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `expected_ready_date` | timestamp | yes | |

#### `print.completed` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `quantity_printed` | int | yes | |

#### `print.ready_to_ship` (event)

Sent together with a `transport.requested` (leg `PRINTZ_TO_CUSTOMER`).

| Field | Type | Required | Notes |
|---|---|---|---|
| `parcel` | Parcel | yes | |
| `ready_at` | timestamp | yes | |

#### `print.delayed` (event)

Sent once for every affected order when a machine breaks down.

| Field | Type | Required | Notes |
|---|---|---|---|
| `exception` | ExceptionInfo | yes | `MACHINE_BREAKDOWN`, dimension `TIME`, with `revised_date` |

#### `print.failed` (event)

Also sent when PRINTZ refuses a reprint of an order it has no print job of. The job is then not saved.

| Field | Type | Required | Notes |
|---|---|---|---|
| `exception` | ExceptionInfo | yes | `PRINT_FAILED`, dimension `QUALITY` |

### DHL

```mermaid
classDiagram
  class TransportRequested
  class ShipmentRegistered
  class ShipmentPickedUp
  class ShipmentInTransit
  class ShipmentDelivered
  class ShipmentDelayed
  class ShipmentFailed
  ShipmentBase <|-- ShipmentRegistered
  ShipmentBase <|-- ShipmentPickedUp
  ShipmentBase <|-- ShipmentInTransit
  ShipmentBase <|-- ShipmentDelivered
  ShipmentBase <|-- ShipmentDelayed
  ShipmentBase <|-- ShipmentFailed
  TransportRequested "1" *-- "2" Address : origin, destination
  TransportRequested "1" *-- "1" Parcel : parcel
  ShipmentDelayed "1" *-- "1" ExceptionInfo : exception
  ShipmentFailed "1" *-- "1" ExceptionInfo : exception
```

#### `transport.requested` (command)

Sent by the service that needs something transported.

| Field | Type | Required | Notes |
|---|---|---|---|
| `request_id` | uuid | yes | The same request never creates two shipments |
| `leg` | TransportLeg | yes | |
| `reference_type` | ReferenceType | yes | |
| `reference_id` | uuid | yes | `order_id`, `restock_order_id` or `return_id` |
| `order_id` | uuid | no | Required when `reference_type` is `RETURN` |
| `origin` | Address | yes | |
| `destination` | Address | yes | |
| `parcel` | Parcel | yes | |
| `is_priority` | boolean | yes | |
| `requested_pickup_date` | timestamp | yes | |

| Leg | Sent by | Reference type |
|---|---|---|
| `SUPPLIER_TO_WAREHOUSE` | HK Export | `RESTOCK_ORDER` |
| `WAREHOUSE_TO_PRINTZ` | Warehouse | `ORDER` |
| `PRINTZ_TO_CUSTOMER` | PRINTZ | `ORDER` |
| `CUSTOMER_TO_WAREHOUSE` | Webshop | `RETURN` |

All shipment messages below include all fields of `ShipmentBase`.

#### `shipment.registered` (event)

Sent when DHL has created the shipment and the tracking number.

| Field | Type | Required | Notes |
|---|---|---|---|
| `expected_delivery_date` | timestamp | yes | |
| `van_type` | string | yes | Calculated from weight and volume |
| `van_count` | int | yes | |

#### `shipment.picked_up` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `picked_up_at` | timestamp | yes | |

#### `shipment.in_transit` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `location` | string | no | |

#### `shipment.delivered` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `delivered_at` | timestamp | yes | |

#### `shipment.delayed` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `exception` | ExceptionInfo | yes | See the table below, with `revised_date` |

#### `shipment.failed` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `exception` | ExceptionInfo | yes | See the table below |

| Exception type | Message | Dimension |
|---|---|---|
| `CUSTOMS_DELAY` | `shipment.delayed` | `TIME`, only for shipments from outside NL |
| `VEHICLE_SHORTAGE` | `shipment.delayed` | `QUANTITY` |
| `STAFF_UNAVAILABLE` | `shipment.delayed` | `QUANTITY` |
| `LOST_PACKAGE` | `shipment.failed` | `QUANTITY` |
| `FAILED_DELIVERY` | `shipment.failed` | `TIME` |
| `WRONG_ADDRESS` | `shipment.failed` | `QUALITY` |

### HK Export

```mermaid
classDiagram
  class RestockConfirmed
  class RestockDispatched
  class RestockDelayed
  RestockBase <|-- RestockConfirmed
  RestockBase <|-- RestockDispatched
  RestockBase <|-- RestockDelayed
  RestockDelayed "1" *-- "1" ExceptionInfo : exception
```

All HK Export messages include all fields of `RestockBase`.

#### `restock.confirmed` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `quantity_ordered` | int | yes | |
| `expected_delivery_date` | timestamp | yes | Order date + 2 weeks |

#### `restock.dispatched` (event)

Sent together with a `transport.requested` (leg `SUPPLIER_TO_WAREHOUSE`), once per shipment. A partial delivery gives one event for each shipment, so a consumer adds up `quantity_dispatched` of all events of a restock order to get the total sent.

| Field | Type | Required | Notes |
|---|---|---|---|
| `quantity_ordered` | int | yes | |
| `quantity_dispatched` | int | yes | Sent in this shipment, not the total so far |
| `is_partial` | boolean | yes | True when part of the order is still open after this shipment |
| `dispatched_at` | timestamp | yes | When this shipment was sent |
| `problem_dimension` | ProblemDimension | no | `QUANTITY` when `is_partial` is true: less was sent than was still open. Left out for a full dispatch |

#### `restock.delayed` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `exception` | ExceptionInfo | yes | `DISPATCH_DELAY`, with `revised_date` |

### Control Tower

```mermaid
classDiagram
  class ReprintRequested
  class ShipmentRedeliveryRequested
  class RestockExtraRequested
  class OrderPriorityChanged
  class PartnerMessageSent
  class CustomerUpdateRequested
  ShipmentRedeliveryRequested "1" *-- "0..1" Address : new_address
```

The Control Tower sends commands to start an action at a partner. The `action_id` is the same as `PARTNER_ACTION.action_id` in the Control Tower database. The partner answers with its normal events, with `causation_id` set to the `event_id` of the command. The Control Tower marks the action as completed when that answer arrives.

#### `reprint.requested` (command)

Sent to the warehouse, because a reprint needs a new blank product. The warehouse reserves it and sends `print.requested` with `is_reprint` true.

| Field | Type | Required | Notes |
|---|---|---|---|
| `action_id` | uuid | yes | |
| `order_id` | uuid | yes | |
| `order_item_id` | uuid | yes | |
| `sku` | string | yes | |
| `quantity` | int | yes | |
| `reason` | string | yes | |

#### `shipment.redelivery.requested` (command)

| Field | Type | Required | Notes |
|---|---|---|---|
| `action_id` | uuid | yes | |
| `order_id` | uuid | yes | |
| `tracking_number` | string | yes | |
| `new_address` | Address | no | Only after `WRONG_ADDRESS` |
| `reason` | string | yes | |

#### `restock.extra.requested` (command)

The warehouse answers with `restock.ordered` with `trigger_type` `MANUAL`. There is no order or restock order yet, so the `correlation_id` of this command is its `action_id`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `action_id` | uuid | yes | Also the `correlation_id` of the envelope |
| `sku` | string | yes | |
| `quantity` | int | yes | |
| `reason` | string | yes | |

#### `order.priority_changed` (event)

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_id` | uuid | yes | |
| `is_priority` | boolean | yes | |

#### `partner.message.sent` (command)

| Field | Type | Required | Notes |
|---|---|---|---|
| `message_id` | uuid | yes | |
| `order_id` | uuid | yes | |
| `recipient` | Partner | yes | Every service ignores messages for another recipient |
| `body` | string | yes | |

#### `customer.update.requested` (command)

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_ids` | uuid[] | yes | At least 1 |
| `message` | string | yes | |

## RabbitMQ setup

All messages go to one `topic` exchange called `gifts4u.events`. The routing key is the `event_type`. Every service has its own durable queues and only binds the message types it needs, for example `warehouse.orders` on `order.received`. The Control Tower binds `#` and receives everything.

The current starter code uses a `fanout` exchange called `orders`. This has to be changed to the topic exchange.

## Reliability

- **Outbox:** a service saves the message in its `OUTBOX_EVENT` table in the same transaction as its own data. A background job sends it to RabbitMQ. If RabbitMQ is down, the message is sent later.
- **Duplicates:** a message can arrive twice. Every consumer saves the `event_id`s it has processed and skips duplicates.
- **Order:** messages can arrive in a different order. A status never goes back, for example a late `print.started` does not undo "Ready to ship".
- **Failing messages:** when the Control Tower can't process a message, it tries 3 more times, 1 second apart. If it still fails, the message moves to the queue `control-tower.dead-letter`, with the reason in the header `reason`, and the next messages continue. Nothing reads that queue automatically: someone looks at the message and sends it again.
- **Unknown events:** the Control Tower saves an event type it doesn't know in its event log and logs a warning. If it is about a known order, it shows in the timeline and counts as the last update; the status stays the same.
- **Versions:** new optional fields can be added without a new version. Consumers ignore fields they don't know. When a field is removed or renamed, `event_version` goes up.
