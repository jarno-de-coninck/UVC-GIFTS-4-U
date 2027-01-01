# API Specification

This document describes the REST API of each microservice. The frontends call these endpoints through the API gateway. The services do not call each other's API: they communicate through RabbitMQ, see the [API Message Design](api-message-design.md).

## General

- Base URL through the gateway: `http://localhost:3000/api/<service>`, for example `GET /api/webshop/products`.
- Requests and responses are JSON. Field names are `snake_case`. Types and shared objects (`Address`, `OrderLine`, `Personalisation`, `Parcel`) are the same as in the message design.
- Lists support `page` and `page_size` and return `{ "data": [...], "page": 1, "page_size": 25, "total": 140 }`.
- Endpoints that only send a message to RabbitMQ return `202 Accepted`.
- Webshop endpoints with `JWT` in the Auth column need a login token. The other frontends are internal and have no login.
- The priority of each endpoint comes from the requirement it is needed for.

Every service section has the same parts:

- **Endpoints:** all endpoints with their success status and the resource they return.
- **Resources:** which [ERD](erd.md) table each resource is based on. A resource that is a copy of one table only lists the differences. A resource that combines several tables has its own field table.
- **Request bodies:** the fields of every request with a body.
- **Errors:** errors that are specific for the service.

Errors always have this format:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "The delivery address is incomplete."
  }
}
```

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Invalid input |
| 401 | `UNAUTHENTICATED` | Not logged in |
| 404 | `NOT_FOUND` | Not found |
| 409 | `CONFLICT` | Not possible in the current state |
| 422 | `BUSINESS_RULE_VIOLATED` | Breaks a business rule |
| 500 | `INTERNAL_ERROR` | Unexpected error on the server |
| 502 | `UNAVAILABLE` | The API gateway cannot reach the service behind it |

## Services

| Service | Port | Gateway prefix |
|---|---|---|
| api-gateway-service | 3000 | |
| webshop-service | 4002 | `/api/webshop` |
| warehouse-service | 4003 | `/api/warehouse` |
| printz-service | 4004 | `/api/printz` |
| dhl-service | 4005 | `/api/dhl` |
| hk-export-service | 4006 | `/api/hk-export` |
| control-tower-service | 4007 | `/api/control-tower` |

The paths below are without the gateway prefix.

## API gateway

The gateway forwards every request to the right service and checks the login token for the webshop. It has one own endpoint:

| Method | Path | Description | Success |
|---|---|---|---|
| GET | `/health` | Shows which services are reachable | 200 |

## Webshop

### Endpoints

| Method | Path | Auth | Description | Success | Priority |
|---|---|---|---|---|---|
| POST | `/customers` | | Create an account | 201 Customer | Should Have |
| POST | `/customers/login` | | Log in | 200 Login | Should Have |
| GET | `/customers/me` | JWT | Current customer | 200 Customer | Should Have |
| GET | `/products` | | All products with stock and delivery time | 200 Product[] | Must Have |
| GET | `/products/{sku}` | | One product | 200 Product | Must Have |
| POST | `/uploads` | | Upload a photo or logo | 201 Upload | Must Have |
| POST | `/orders` | JWT or guest | Place an order | 201 Order | Must Have |
| GET | `/orders` | JWT | My orders | 200 Order[] | Should Have |
| GET | `/orders/{order_id}` | JWT | One order with status and history | 200 Order | Should Have |
| POST | `/orders/{order_id}/returns` | JWT | Request a return | 201 Return | Should Have |

### Resources

| Resource | Based on | Notes |
|---|---|---|
| Customer | `CUSTOMER` | Without `password_hash` |
| Login | | `token` (string, JWT) and `customer` (Customer) |
| Product | `PRODUCT` | `cached_stock_level` is returned as `stock_level`. Adds `in_stock` and `expected_delivery_days` (6 when in stock, more when out of stock). |
| Upload | | `asset_url` (string), used in `personalisation.asset_url` |
| Order | `ORDER`, `ORDER_ITEM` | See below |
| Return | `RETURN_REQUEST` | |

**Order**

| Field | Type | Notes |
|---|---|---|
| `order_id` | uuid | |
| `order_number` | string | |
| `status` | string | Same statuses as in the Control Tower |
| `is_priority` | boolean | True for B2B |
| `payment_status` | string | `PAID` or `FAILED` |
| `total` | decimal | Calculated from the items |
| `promised_delivery_date` | timestamp | `ORDER.estimated_delivery_date` |
| `delivery_warning` | string | Filled when a product can't be delivered within 6 days |
| `delivery_address` | Address | |
| `items` | OrderLine[] | |
| `history` | object[] | `status` and `occurred_at` per step, only in `GET /orders/{order_id}` |

### Request bodies

**POST /customers**

| Field | Type | Required | Notes |
|---|---|---|---|
| `email` | string | yes | |
| `password` | string | yes | At least 8 characters |
| `full_name` | string | yes | |
| `customer_type` | CustomerType | yes | |
| `company_name` | string | no | Required for B2B |

**POST /customers/login**

| Field | Type | Required | Notes |
|---|---|---|---|
| `email` | string | yes | |
| `password` | string | yes | |

**POST /uploads**

| Field | Type | Required | Notes |
|---|---|---|---|
| `file` | file | yes | `multipart/form-data`, PNG or JPG |

**POST /orders**

| Field | Type | Required | Notes |
|---|---|---|---|
| `items` | OrderLine[] | yes | Without `order_item_id` |
| `delivery_address` | Address | yes | All fields required |
| `payment_method` | string | yes | `IDEAL`, `CREDIT_CARD` or `INVOICE` |
| `simulate_payment` | string | no | `SUCCESS` (default) or `FAILED` |
| `guest` | object | no | `email` and `full_name`, only without a token |

**POST /orders/{order_id}/returns**

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_item_id` | uuid | yes | |
| `quantity` | int | yes | |
| `reason` | ReturnReason | yes | |
| `customer_notes` | string | no | |

### Errors

| Endpoint | Status | When |
|---|---|---|
| `POST /customers` | 409 | Email already in use |
| `POST /customers/login` | 401 | Wrong email or password |
| `POST /orders` | 400 | Address incomplete, unknown SKU, or a personalisation without its `text` (TEXT) or `asset_url` (PHOTO, LOGO) |
| `POST /orders` | 402 | Payment failed. The order is saved with `payment_status` `FAILED` and no message is sent. |
| `POST /orders/{order_id}/returns` | 409 | Order is not delivered yet |

## Warehouse

### Endpoints

| Method | Path | Description | Success | Priority |
|---|---|---|---|---|
| GET | `/inventory` | Stock and reorder point per SKU | 200 InventoryItem[] | Must Have |
| GET | `/inventory/{sku}` | One SKU | 200 InventoryItem | Must Have |
| GET | `/inventory/{sku}/movements` | Stock movement history of one SKU | 200 StockMovement[] | Must Have |
| PATCH | `/inventory/{sku}` | Change reorder point, batch size or minimum store stock | 200 InventoryItem | Should Have |
| GET | `/seasonal-thresholds` | All seasonal minimum stock levels | 200 SeasonalThreshold[] | Should Have |
| POST | `/seasonal-thresholds` | Add a seasonal minimum stock level | 201 SeasonalThreshold | Should Have |
| PUT | `/seasonal-thresholds/{threshold_id}` | Change a seasonal minimum stock level | 200 SeasonalThreshold | Should Have |
| DELETE | `/seasonal-thresholds/{threshold_id}` | Delete a seasonal minimum stock level | 204 | Should Have |
| GET | `/restock-orders` | Restock orders to Hong Kong | 200 RestockOrder[] | Should Have |

The stock itself can't be changed through the API. It only changes through messages (orders, restocks and returns).

### Resources

| Resource | Based on | Notes |
|---|---|---|
| InventoryItem | `INVENTORY_ITEM` | Adds `quantity_reserved`, `quantity_available`, `reorder_point` (the active one, including a seasonal threshold) and `is_below_reorder_point` |
| SeasonalThreshold | `SEASONAL_THRESHOLD` | |
| RestockOrder | `RESTOCK_ORDER` | |
| StockMovement | `STOCK_MOVEMENT` | Adds `reason` |

### Request bodies

**PATCH /inventory/{sku}**

| Field | Type | Required | Notes |
|---|---|---|---|
| `default_reorder_point` | int | no | 0 or higher |
| `default_batch_size` | int | no | 1 or higher |
| `physical_store_min_stock` | int | no | 0 or higher |

**POST /seasonal-thresholds** and **PUT /seasonal-thresholds/{threshold_id}**

| Field | Type | Required | Notes |
|---|---|---|---|
| `sku` | string | yes | |
| `label` | string | yes | For example `Christmas 2026` |
| `min_stock_level` | int | yes | 0 or higher |
| `batch_size` | int | yes | 1 or higher |
| `start_date` | date | yes | |
| `end_date` | date | yes | After `start_date` |

### Errors

| Endpoint | Status | When |
|---|---|---|
| `POST /seasonal-thresholds` | 409 | Overlaps with another threshold for the same SKU |
| `PUT /seasonal-thresholds/{threshold_id}` | 409 | Overlaps with another threshold for the same SKU |

## PRINTZ

### Endpoints

| Method | Path | Description | Success | Priority |
|---|---|---|---|---|
| GET | `/print-jobs` | Print queue, B2B first | 200 PrintJob[] | Should Have |
| GET | `/print-jobs/{print_job_id}` | One print job | 200 PrintJob | Should Have |
| POST | `/print-jobs/{print_job_id}/advance` | Move the job to the next status and send the event | 200 PrintJob | Must Have |
| POST | `/print-jobs/{print_job_id}/print-again` | Put a failed job back in the queue | 200 PrintJob | Must Have |
| POST | `/scenarios/machine-breakdown` | Simulate a machine breakdown | 202 ScenarioResult | Must Have |
| POST | `/print-jobs/{print_job_id}/scenarios/print-failed` | Simulate a failed print | 202 ScenarioResult | Must Have |
| GET | `/machine` | Whether the printer works or is broken down | 200 MachineState | Must Have |
| POST | `/machine/repair` | Confirm the repair after a machine breakdown, so printing continues | 200 MachineState | Must Have |
| GET | `/capacity` | Capacity per day | 200 DailyCapacity[] | Could Have |
| PUT | `/capacity/{capacity_date}` | Set the capacity of a day | 200 DailyCapacity | Could Have |

### Resources

| Resource | Based on | Notes |
|---|---|---|
| PrintJob | `PRINT_JOB` | The `personalisation_*` columns are returned as one `personalisation` object. `status` is `WAITING_FOR_BLANKS`, `QUEUED`, `PRINTING`, `PRINTED`, `READY_TO_SHIP` or `FAILED` (after a failed print, until it is printed again). |
| ScenarioResult | | `affected_order_ids` (uuid[]): the orders that got an exception |
| MachineState | `MACHINE_BREAKDOWN` | `status` is `WORKING` or `BROKEN_DOWN`. When broken down also `reason`, `broke_down_at` and `expected_repair_at` (`broke_down_at` + `delay_hours`) of the latest breakdown that is not repaired |
| DailyCapacity | `DAILY_CAPACITY` | `capacity_date` is a date (`YYYY-MM-DD`). Adds `planned_jobs`: the number of print jobs whose `scheduled_date` is that day. `GET /capacity` returns today and later days, earliest first |

### Request bodies

**POST /scenarios/machine-breakdown**

| Field | Type | Required | Notes |
|---|---|---|---|
| `reason` | string | yes | |
| `delay_hours` | int | yes | 1 or higher |

**POST /print-jobs/{print_job_id}/scenarios/print-failed**

| Field | Type | Required | Notes |
|---|---|---|---|
| `reason` | string | yes | |

**PUT /capacity/{capacity_date}**

| Field | Type | Required | Notes |
|---|---|---|---|
| `max_jobs_per_day` | int | yes | 0 or higher |

### Errors

| Endpoint | Status | When |
|---|---|---|
| `POST /print-jobs/{print_job_id}/advance` | 409 | Job is waiting for blanks, already ready to ship, or failed (it goes back to the queue with print-again) |
| `POST /print-jobs/{print_job_id}/advance` | 409 | The printer is broken down and the job is queued or printing: it cannot start or finish printing until the repair is confirmed |
| `POST /print-jobs/{print_job_id}/print-again` | 404 | Job does not exist |
| `POST /print-jobs/{print_job_id}/print-again` | 409 | Job did not fail |
| `POST /print-jobs/{print_job_id}/scenarios/print-failed` | 404 | Job does not exist |
| `POST /print-jobs/{print_job_id}/scenarios/print-failed` | 409 | Job is not printing |
| `POST /machine/repair` | 409 | The printer is not broken down |
| `PUT /capacity/{capacity_date}` | 400 | `capacity_date` is not a date as `YYYY-MM-DD` |

## DHL

### Endpoints

| Method | Path | Description | Success | Priority |
|---|---|---|---|---|
| GET | `/shipments` | All shipments, filter on `leg` and `status` | 200 Shipment[] | Must Have |
| GET | `/shipments/{tracking_number}` | One shipment with its history | 200 Shipment | Must Have |
| POST | `/shipments/{tracking_number}/advance` | Move to the next status and send the event | 200 Shipment | Must Have |
| POST | `/shipments/{tracking_number}/scenarios` | Simulate an exception | 202 Shipment | Must Have |

### Resources

| Resource | Based on | Notes |
|---|---|---|
| Shipment | `SHIPMENT`, `SHIPMENT_EVENT` | Adds `van_type` and `van_count` (calculated from weight and volume) and `history` with the `SHIPMENT_EVENT` rows. `status` is `REGISTERED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `DELAYED` or `FAILED`. |

### Request bodies

**POST /shipments/{tracking_number}/scenarios**

| Field | Type | Required | Notes |
|---|---|---|---|
| `exception_type` | ExceptionType | yes | One of the DHL exception types from the message design |
| `reason` | string | yes | |
| `delay_days` | int | no | Required for `CUSTOMS_DELAY`, `VEHICLE_SHORTAGE` and `STAFF_UNAVAILABLE` |

### Errors

| Endpoint | Status | When |
|---|---|---|
| `POST /shipments/{tracking_number}/advance` | 409 | Shipment is already delivered |
| `POST /shipments/{tracking_number}/scenarios` | 409 | Shipment is already delivered |
| `POST /shipments/{tracking_number}/scenarios` | 422 | `CUSTOMS_DELAY` on a shipment from the Netherlands |

## HK Export

### Endpoints

| Method | Path | Description | Success | Priority |
|---|---|---|---|---|
| GET | `/restock-orders` | Incoming restock orders | 200 SupplierRestockOrder[] | Must Have |
| GET | `/restock-orders/stream` | Live updates of the restock order table (Server-Sent Events) | 200 `text/event-stream` | Must Have |
| GET | `/restock-orders/{restock_order_id}` | One restock order with its exceptions | 200 SupplierRestockOrder | Must Have |
| POST | `/restock-orders/{restock_order_id}/dispatch` | Dispatch the order | 200 SupplierRestockOrder | Must Have |
| POST | `/restock-orders/{restock_order_id}/scenarios/delay` | Simulate a delay | 202 SupplierRestockOrder | Must Have |

New restock orders are confirmed automatically when they arrive, so there is no endpoint for that.

`GET /restock-orders/stream` keeps the connection open and is not JSON. Every time a restock order is saved, dispatched or delayed, it sends one message that only says something changed:

```text
data: restock-orders-changed
```

The frontend then reloads `GET /restock-orders`. The message has no data, so a dropped connection loses nothing: the browser reconnects by itself (US-HK-06 AC2).

### Resources

| Resource | Based on | Notes |
|---|---|---|
| SupplierRestockOrder | `SUPPLIER_RESTOCK_ORDER`, `DISPATCH_EXCEPTION` | Adds `exceptions` with the `DISPATCH_EXCEPTION` rows |

### Request bodies

**POST /restock-orders/{restock_order_id}/dispatch**

| Field | Type | Required | Notes |
|---|---|---|---|
| `quantity_dispatched` | int | yes | 1 or higher. Lower than ordered is a partial delivery. |

**POST /restock-orders/{restock_order_id}/scenarios/delay**

| Field | Type | Required | Notes |
|---|---|---|---|
| `reason` | string | yes | |
| `problem_dimension` | ProblemDimension | yes | |
| `delay_days` | int | yes | 1 or higher |

### Errors

| Endpoint | Status | When |
|---|---|---|
| `POST /restock-orders/{restock_order_id}/dispatch` | 409 | Order is already fully dispatched |
| `POST /restock-orders/{restock_order_id}/dispatch` | 422 | `quantity_dispatched` is higher than what is still open |
| `POST /restock-orders/{restock_order_id}/scenarios/delay` | 409 | Order is already fully dispatched, so it can't be delayed |

## Control Tower

### Endpoints

| Method | Path | Description | Success | Priority |
|---|---|---|---|---|
| GET | `/orders` | Open orders, and delivered orders that are flagged or have a return without an agreed outcome. Filter on `status`, `is_priority` and `sku`. Priority orders (B2B by default) first, then the earliest promised delivery date. | 200 TrackedOrder[] | Must Have |
| GET | `/orders/{order_id}` | One order with its exceptions | 200 TrackedOrder | Must Have |
| GET | `/orders/{order_id}/events` | Timeline of the order | 200 OrderEvent[] | Must Have |
| PATCH | `/orders/{order_id}` | Change the priority | 200 TrackedOrder | Should Have |
| PUT | `/orders/{order_id}/notes` | Save the employee's note on the order, replacing the previous one. Also for a delivered order | 200 TrackedOrder | Must Have |
| POST | `/orders/{order_id}/flag` | Flag the order and send an email. Also for a delivered order | 200 TrackedOrder | Should Have |
| DELETE | `/orders/{order_id}/flag` | Remove the flag, without an email. Changes nothing when the order is not flagged | 200 TrackedOrder | Should Have |
| POST | `/orders/{order_id}/messages` | Send a message to a partner | 202 | Could Have |
| GET | `/exceptions` | Exceptions of all orders, newest first, also the resolved ones and those of delivered orders. Filter on `follow_up_status`, one or more with a comma between them: `OPEN,IN_PROGRESS` returns every exception that is not resolved. `open_orders=true` returns only those of the orders in `GET /orders` | 200 OrderException[] | Must Have |
| PATCH | `/exceptions/{exception_id}` | Assign an exception or change its follow-up status | 200 OrderException | Could Have |
| GET | `/notifications` | Notifications, newest first. `is_read=false` returns only the unread ones, so its `total` is the number of unread notifications | 200 Notification[] | Should Have |
| PATCH | `/notifications/{notification_id}` | Mark as read (`is_read: true`) or unread (`false`) | 200 Notification | Should Have |
| GET | `/stock` | Stock per SKU with stock risk | 200 StockItem[] | Must Have |
| GET | `/stock/{sku}/affected-orders` | Open orders with this SKU | 200 TrackedOrder[] | Must Have |
| GET | `/restock-orders` | Restock orders with delays | 200 RestockOverview[] | Must Have |
| POST | `/actions` | Start an action at a partner | 202 PartnerAction | Must Have |
| GET | `/actions` | Actions and their status | 200 PartnerAction[] | Must Have |
| GET | `/trends` | Orders and stock per SKU per week, from `from` to `to` (`YYYY-MM-DD`). By default the last 12 weeks, at most 104 weeks. Weeks start on Monday 00:00 Amsterdam time. With `sku`, every week also has the stock level of that SKU. Not paginated: returns `{ "data": [...] }` with every week of the period | 200 StockTrend[] | Should Have |
| GET | `/kpis` | KPI overview of the period from `from` to `to` (`YYYY-MM-DD`), with the same default and limit as `/trends`. Days are counted in Amsterdam time. Not paginated: returns `{ "data": [...] }` | 200 Kpi[] | Could Have |
| GET | `/partner-performance` | Delays and errors per company in the period from `from` to `to` (`YYYY-MM-DD`), with the same default and limit as `/trends`. Days are counted in Amsterdam time. Not paginated: returns `{ "data": [...] }`, always with `WAREHOUSE`, `PRINTZ`, `DHL` and `HK_EXPORT` | 200 PartnerPerformance[] | Could Have |
| GET | `/partner-performance/{partner}/problems` | The delays and errors behind the numbers of one company, newest first, for the same period. Not paginated: returns `{ "data": [...] }` | 200 PartnerProblem[] | Could Have |
| POST | `/customer-updates` | Send an update to the customers of several orders | 202 | Could Have |

### Resources

| Resource | Based on | Notes |
|---|---|---|
| TrackedOrder | `TRACKED_ORDER`, `TRACKED_ORDER_ITEM`, `ORDER_EXCEPTION`, `ORDER_RETURN` | See below |
| OrderEvent | `ORDER_EVENT` | `partner_id` is returned as the partner name in `producer` |
| OrderException | `ORDER_EXCEPTION` | Adds `expected_restock_date` (timestamp or null): for an out-of-stock exception, the earliest `expected_delivery_date` of a `RESTOCK_OVERVIEW` row for its SKU that is not delivered yet; null otherwise. In `/exceptions` it also has `order_id`, `order_number`, `reason`, `follow_up_status` (`OPEN`, `IN_PROGRESS` or `RESOLVED`) and `assigned_to` (string or null) |
| Notification | `NOTIFICATION` | Adds `order_number`, and from its exception `exception_type` and `responsible_partner` (the partner name, or null when the sender is not a supply chain partner). A lead time alert (CT-FR028) has no exception: `exception_type` is null and `responsible_partner` is that of the order |
| StockItem | `STOCK_SNAPSHOT` | Adds `is_stock_risk` (true when `current_stock` is below `reorder_point`) |
| RestockOverview | `RESTOCK_OVERVIEW` | |
| PartnerAction | `PARTNER_ACTION` | |
| StockTrend | `ORDER_EVENT` | Counted per week when requested, so it can't drift from the timeline: `week_start_date` (the Monday) and `order_count` (the `order.received` events of that week). Only with `sku`: `stock_level`, the `quantity_available` of the last `stock.level_changed` of that SKU up to the end of the week, or `null` before its first known level |
| Kpi | | `name` (`ON_TIME_PERCENTAGE`, `OPEN_EXCEPTIONS` or `AVERAGE_LEAD_TIME_DAYS`), `value` (decimal) and `status` (`OK`, `WARNING` for orange or `CRITICAL` for red). Without data in the period, `value` and `status` are `null`. See below |
| PartnerPerformance | `ORDER_EVENT` | Counted when requested: `partner`, `delays` (its `print.delayed`, `shipment.delayed` and `restock.delayed` events) and `errors` (its `stock.out_of_stock`, `print.failed` and `shipment.failed` events). An event counts for the company that sent it, so a delay of DHL on the way from Hong Kong counts for DHL |
| PartnerProblem | `ORDER_EVENT` | One delay or error: `event_id`, `kind` (`DELAY` or `ERROR`), `exception_type`, `reason`, `occurred_at`, `order_id` and `order_number` (null for a restock and for an unknown order) and `sku` (the SKU that is short or restocked, otherwise null) |

**TrackedOrder**

| Field | Type | Notes |
|---|---|---|
| `order_id` | uuid | |
| `order_number` | string | |
| `customer_type` | CustomerType | |
| `is_priority` | boolean | |
| `skus` | string[] | From `TRACKED_ORDER_ITEM` |
| `items` | OrderItem[] | From `TRACKED_ORDER_ITEM`: `order_item_id`, `sku` and `quantity` of every item, used by `POST /actions` |
| `current_status` | string | See the status table in the message design |
| `promised_delivery_date` | timestamp | |
| `responsible_partner` | Partner | |
| `open_exceptions` | OrderException[] | Exceptions that are not resolved |
| `latest_return` | OrderReturn \| null | The newest return of the order: `return_id`, `step` (`REQUESTED`, `ASSESSED` or `RECEIVED`), `reason` (ReturnReason) and `outcome` (ReturnResolution, null until it is agreed); null when the order has no return |
| `is_flagged` | boolean | |
| `notes` | string \| null | The employee's own note on the order; null until one is saved |
| `last_updated_at` | timestamp | |

**Kpi**

Calculated from `ORDER_EVENT` and `ORDER_EXCEPTION` when requested. "Delivered" is the first `shipment.delivered` of the `PRINTZ_TO_CUSTOMER` leg of an order, on a day of the period. The thresholds of the status are a team choice, except the lead time: 120% of the promised 5 days is the limit the client set (CT-FR028).

| `name` | `value` | `OK` | `WARNING` | `CRITICAL` |
|---|---|---|---|---|
| `ON_TIME_PERCENTAGE` | Percentage of the delivered orders delivered on or before their `promised_delivery_date`, one decimal | 95 or more | 85 up to 95 | Below 85 |
| `OPEN_EXCEPTIONS` | Number of exceptions that are not resolved on the open orders of the overview, now, whatever the period | 0 to 4 | 5 to 9 | 10 or more |
| `AVERAGE_LEAD_TIME_DAYS` | Average days from `order.received` to delivered, of the delivered orders, one decimal | 5 or less | Up to 6 | More than 6 |

### Request bodies

**PATCH /orders/{order_id}**

| Field | Type | Required | Notes |
|---|---|---|---|
| `is_priority` | boolean | yes | Sends `order.priority_changed`, only when the priority changes |

**PUT /orders/{order_id}/notes**

| Field | Type | Required | Notes |
|---|---|---|---|
| `notes` | string | yes | At most 2000 characters. Empty, or only spaces, clears the note: saved as `null` |

**POST /orders/{order_id}/flag**

| Field | Type | Required | Notes |
|---|---|---|---|
| `issue` | string | yes | 1 to 2000 characters |
| `responsible_partner` | Partner | yes | |

**POST /orders/{order_id}/messages**

| Field | Type | Required | Notes |
|---|---|---|---|
| `recipient` | Partner | yes | `WAREHOUSE`, `PRINTZ`, `DHL` or `HK_EXPORT`. Gets the message by email; also sends `partner.message.sent` |
| `body` | string | yes | 1 to 2000 characters |

**PATCH /exceptions/{exception_id}**

| Field | Type | Required | Notes |
|---|---|---|---|
| `assigned_to` | string \| null | no | A person or partner, at most 100 characters. Text, because there are no user accounts (CT-FR031). `null` or an empty text removes the assignee |
| `follow_up_status` | string | no | `OPEN`, `IN_PROGRESS` or `RESOLVED` |

A field that is left out stays the same.

**PATCH /notifications/{notification_id}**

| Field | Type | Required | Notes |
|---|---|---|---|
| `is_read` | boolean | yes | |

**POST /actions**

| Field | Type | Required | Notes |
|---|---|---|---|
| `action_type` | string | yes | `REPRINT`, `REDELIVERY` or `EXTRA_RESTOCK` |
| `order_id` | uuid | no | Required for `REPRINT` and `REDELIVERY` |
| `order_item_id` | uuid | no | Required for `REPRINT` |
| `tracking_number` | string | no | Not sent: for `REDELIVERY` the Control Tower takes it from the last `shipment.*` event of the order's parcel to the customer |
| `new_address` | Address | no | Only for `REDELIVERY`, after a `WRONG_ADDRESS` exception. Passed on to DHL in `shipment.redelivery.requested` |
| `sku` | string | no | Required for `EXTRA_RESTOCK` |
| `quantity` | int | no | Required for `REPRINT` and `EXTRA_RESTOCK`. For `REPRINT` at most the ordered quantity of the item |
| `reason` | string | yes | |

| action_type | Sends |
|---|---|
| `REPRINT` | `reprint.requested` |
| `REDELIVERY` | `shipment.redelivery.requested` |
| `EXTRA_RESTOCK` | `restock.extra.requested` |

**POST /customer-updates**

| Field | Type | Required | Notes |
|---|---|---|---|
| `order_ids` | uuid[] | yes | Sends `customer.update.requested` |
| `message` | string | yes | |

### Errors

| Endpoint | Status | When |
|---|---|---|
| `POST /actions` | 400 | A field that is required for the `action_type` is missing |
| `POST /actions` | 400 | The `quantity` of a `REPRINT` is higher than the ordered quantity of the item |
| `POST /actions` | 404 | Unknown order item (`REPRINT`), order (`REDELIVERY`) or SKU (`EXTRA_RESTOCK`) |
| `POST /actions` | 409 | `REDELIVERY` for an order that is not `IN_TRANSIT`: not picked up yet, or already delivered |
| `PATCH /orders/{order_id}` | 409 | The order is already delivered |
| `PUT /orders/{order_id}/notes` | 400 | `notes` is missing, not a string, or longer than 2000 characters |
| `POST /orders/{order_id}/flag` | 400 | `issue` is empty or longer than 2000 characters, or `responsible_partner` is not a Partner |
| `POST /orders/{order_id}/flag` | 409 | The order is already flagged |
| `POST /orders/{order_id}/messages` | 400 | `body` is empty or longer than 2000 characters, or `recipient` is not one of the four partners |
| `POST /orders/{order_id}/messages` | 500 | The email can't be sent. Nothing is saved, so the message can be sent again |
| `GET /trends` | 400 | `from` or `to` is not a date as `YYYY-MM-DD`, or `from` is after `to` (today when not given) |
| `GET /trends` | 400 | The period is longer than 104 weeks |
| `GET /kpis` | 400 | The same as `GET /trends` |
| `GET /partner-performance` | 400 | The same as `GET /trends` |
| `GET /partner-performance/{partner}/problems` | 400 | The same as `GET /trends` |
| `GET /partner-performance/{partner}/problems` | 404 | `partner` is not `WAREHOUSE`, `PRINTZ`, `DHL` or `HK_EXPORT` |
