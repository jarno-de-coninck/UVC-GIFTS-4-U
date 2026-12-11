# Activity Diagram: PRINTZ

Activity diagram of the complete PRINTZ process (`printz-service`), matching the [Process print order use case specification](../use-cases/process-print-order.md) (UC-05, `#225`).

The draw.io source is embedded in the PNG: open [`products/images/activity-diagram-printz.drawio.png`](../images/activity-diagram-printz.drawio.png) in draw.io to edit it.

## Process print order (including reprint)

Shows the print order flow across the Warehouse, PRINTZ and DHL swimlanes: from the warehouse sending the print order and the blanks, through the print queue (B2B first, within the daily capacity), printing with the machine breakdown and failed print scenarios, to the DHL transport request to the customer. A reprint requested by the Control Tower follows the same flow.

![PRINTZ Activity Diagram](../images/activity-diagram-printz.drawio.png)

## Key choices

- **Reprint through the warehouse:** the Control Tower sends `reprint.requested` to the warehouse, which reserves a new blank and sends `print.requested` with `is_reprint` true (API Message Design). That is why the reprint starts in the Warehouse lane and then follows exactly the same flow as a new order (`PZ-FR008`).
- **Fork and join for the blanks:** the warehouse sends the print order to PRINTZ and the blanks through DHL at the same time (fork). PRINTZ only queues the job when both have arrived: the saved print job and `shipment.delivered` with leg `WAREHOUSE_TO_PRINTZ` (join). Until then the job waits as `WAITING_FOR_BLANKS`.
- **Invalid or duplicate print order:** the job is not saved and the error is logged. This ends with a flow final (`X`), because only this print order stops; the service keeps processing other orders.
- **Both scenarios loop back:** a machine breakdown delays all jobs that are not printed yet (`print.delayed`, dimension `TIME`) and printing continues after the employee confirms the repair. A failed print (`print.failed`, dimension `QUALITY`) goes back to `QUEUED` with "Print again", as a new attempt (`PZ-FR004`, `PZ-FR005`, `PZ-FR006`).
- **One transport per order:** PRINTZ only requests transport to the customer when all print jobs of the order are ready, so the customer gets one parcel. The other jobs end with a flow final (`PZ-FR003`).
- **Events through the outbox:** every PRINTZ event is first saved in the outbox, so none is lost when RabbitMQ is down (`PZ-FR011`). This is a note instead of extra actions, to keep the flow readable.
