# Activity Diagram: Handle Exceptions

Activity diagram for the Control Tower (`control-tower-service`). It shows how the GIFTS-4-U Employee follows up on an exception, matching the [Manage exceptions use case specification](../use-cases/manage-exceptions.md).

![Handle Exceptions Activity Diagram](../images/activity-diagram-handle-exception.png)

## Flow

1. The Control Tower shows the order details with its event history and open exceptions.
2. The employee sets the follow-up status of the exception to `IN_PROGRESS`.
3. **Problem solved?** If yes, the employee sets the status to `RESOLVED` and the Control Tower removes it from the open exceptions of the order.
4. If not, the employee chooses the next action:
   - **Flag order:** the order is marked as flagged and an e-mail is sent with the issue and the responsible partner (`CT-FR017`).
   - **Change priority:** the order becomes a priority order and *order.priority_changed* is published, so the warehouse and PRINTZ handle it first (`CT-FR022`).
   - **Message partner:** an e-mail is opened to send a message about the order to the responsible partner (`CT-FR024`).
   - **Trigger partner action:** a re-print or re-delivery is requested with *reprint.requested* or *shipment.redelivery.requested* and saved as a `PARTNER_ACTION` (`CT-FR018`).

## Key Choices

- **Follow-up status:** an exception is always `OPEN`, `IN_PROGRESS` or `RESOLVED` (`CT-FR023`), so the employee can see which exceptions still need work.
- **Resolved, not deleted:** a resolved exception is only removed from the open exceptions. It stays in `ORDER_EXCEPTION` and the order timeline for traceability.
- **Actions do not resolve the exception:** after an action the exception stays open. The employee sets it to `RESOLVED` only when the problem is actually solved, for example when the re-print has been delivered.
