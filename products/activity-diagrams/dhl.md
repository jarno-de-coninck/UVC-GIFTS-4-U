# Activity Diagram: DHL

Activity diagram of the complete DHL process (`dhl-service`), matching the [Deliver shipment use case specification](../use-cases/deliver-shipment.md) (UC-04, `#226`).

The draw.io source is embedded in the PNG: open [`products/images/activity-diagram-dhl.drawio.png`](../images/activity-diagram-dhl.drawio.png) in draw.io to edit it.

## Deliver shipment (including delays, re-delivery and returns)

Shows the shipment flow across four swimlanes: the requesting or receiving service, DHL, the customer and the Control Tower. It starts with a transport request and goes through the van estimate, pickup, customs and transit to delivery. Delays, failed shipments, re-deliveries and returns are part of the same flow.

![DHL Activity Diagram](../images/activity-diagram-dhl.drawio.png)

## Key choices

- **One flow for every leg:** Hong Kong to the warehouse, the warehouse to PRINTZ, PRINTZ to the customer and returns all start with `transport.requested` and follow the same steps (`DHL-FR001`, `DHL-FR010`). Only the start and the end differ: the customer hands over a return, and the receiver is the customer, the warehouse or PRINTZ.
- **Invalid or duplicate request:** no shipment is saved and the reason is logged. This ends with a flow final (`X`), because only this request stops; DHL keeps processing other shipments.
- **Customs only from outside the Netherlands:** a shipment from the Netherlands skips customs, so it can never get a customs delay (`DHL-FR008`).
- **A delay loops back:** `shipment.delayed` contains the reason and the new delivery date (`DHL-FR007`). The shipment then continues from the last step it reached. To keep the diagram readable, the delay is drawn once, on the way; a note says that it can also happen before pickup or transit.
- **A re-delivery is a new shipment:** a failed shipment stays `FAILED`. When the Control Tower asks for a re-delivery (`CT-FR018`), DHL saves a new shipment with its own tracking number and `is_redelivery` true, which follows the same flow from there.
- **Events through the outbox:** every DHL event is first saved in the outbox, so none is lost when RabbitMQ is down (`DHL-FR012`). This is a note instead of extra actions, to keep the flow readable.
