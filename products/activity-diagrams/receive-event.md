# Activity Diagram: Receive and Correlate Events

Activity diagram for the Control Tower (`control-tower-service`). It shows what happens when a partner publishes a message and the Control Tower links it to an order.

![Receive and Correlate Events Activity Diagram](../images/activity-diagram-receive-event.png)

## Flow

1. A partner (Webshop, Warehouse, PRINTZ, DHL or HK Export) publishes an event to the `gifts4u.events` exchange. The Control Tower binds `#`, so it receives every message.
2. The Control Tower consumes the event from its queue.
3. **Is the `event_id` known?** If yes, the message was already processed and is ignored.
4. **Is the order known?** If the `order_id` does not match a tracked order, an error is logged and the flow stops.
5. The event is saved in the order timeline (`ORDER_EVENT`).
6. **Which kind of event?**
   - **Happy flow:** the order status is updated, following the table [Order status in the Control Tower](../api-message-design.md#order-status-in-the-control-tower).
   - **Exception:** the event contains an `ExceptionInfo` and is saved as an exception on the order (`ORDER_EXCEPTION`). The status does not change.
7. The live overview is updated, so the GIFTS-4-U Employee sees the change right away.

## Key Choices

- **Duplicate check first:** RabbitMQ can deliver a message twice. Checking the `event_id` before anything else makes sure an event is never saved or counted twice (see [Reliability](../api-message-design.md#reliability)).
- **Every event goes in the timeline:** the Control Tower saves all messages, also the ones that do not change a status. This gives the full 12-month history per order.
- **Exceptions do not change the status:** a delay or failure is added next to the current status instead of replacing it. A status also never goes back when messages arrive in a different order.
