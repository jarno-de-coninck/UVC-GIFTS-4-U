# Activity Diagram: Hong Kong Novelty Goods

Activity diagram for the future Hong Kong Novelty Goods service (`hk-export-service`), matching the [Dispatch restock order use case specification](../use-cases/dispatch-restock-order.md) (`#227`).

Editable draw.io source:
- [`products/images/activity-dispatch-restock-order.drawio`](../images/activity-dispatch-restock-order.drawio)

## Dispatch Restock Order (Detailed Swimlanes)

Shows the restock order flow across the Warehouse service, Hong Kong Novelty Goods and DHL swimlanes, from receiving the restock order to the DHL transport request, including the automatic confirmation, partial deliveries and dispatch delays.

![Dispatch Restock Order Activity Diagram](../images/activity-dispatch-restock-order.png)

## Key Choices

- **Automatic confirmation:** The restock order is confirmed by the service itself, not by the employee, because it has to be confirmed within 5 seconds (`HK-NFR001`). The expected delivery date is the order date + 14 days (`HK-FR002`).
- **Partial delivery loops back:** After a partial dispatch the rest of the order stays open and goes back to the list, so the employee can dispatch it later (`HK-FR006`).
- **Delay goes back to the list:** A dispatch delay does not end the order. After the delay is saved and published, the order can still be dispatched (`HK-FR004`).
- **Flow final for side branches:** The Warehouse updates and the DHL transport end with a flow final (`X`), because the employee can keep working on the restock order in the meantime. The transport itself continues in the [Reorder stock](reorder-stock.md) diagram.
