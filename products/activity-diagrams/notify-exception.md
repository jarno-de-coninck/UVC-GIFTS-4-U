# Activity Diagram: Notify Exceptions

Activity diagram for the Control Tower (`control-tower-service`). It shows how the GIFTS-4-U Employee is notified when a partner reports an exception, matching the [Manage exceptions use case specification](../use-cases/manage-exceptions.md).

![Notify Exceptions Activity Diagram](../images/activity-diagram-notify-exception.png)

## Flow

1. The Control Tower registers the exception in `ORDER_EXCEPTION` with follow-up status `OPEN`.
2. Three things happen at the same time:
   - **Show frontend changes on order:** the exception is shown on the affected order with the type, the reason and the responsible partner (`CT-FR004`, `CT-FR005`, `CT-FR006`).
   - **Send notification:** the employee gets a `NOTIFICATION` with the order, the reason and the responsible partner (`CT-FR020`, `CT-FR021`).
   - **B2B?** If the exception affects a B2B priority order, a priority e-mail is also sent with the affected orders and the urgency (`CT-FR019`).
3. The employee opens the notification and handles the exception (see [Handle Exceptions](handle-exceptions.md)).

## Key Choices

- **Parallel branches:** showing the exception, sending the notification and sending the e-mail do not depend on each other, so they run at the same time. A slow mail server does not delay the exception on the screen.
- **One notification per exception:** two problems in one order give two exceptions and two notifications (`CT-FR021`), so no problem gets lost.
- **Extra e-mail only for B2B:** B2B orders have priority, so they also get an e-mail. Other orders only get a notification in the Control Tower.
