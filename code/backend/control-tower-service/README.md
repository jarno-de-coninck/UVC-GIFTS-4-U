# control-tower-service

The Control Tower follows every order through the supply chain. It receives the events of the webshop and the partners over RabbitMQ, saves them in its event log and keeps the status, issues, returns and restock orders up to date. The employee can also act on an order, for example request a reprint; the Control Tower then sends a message to the partner. See [products/api-message-design.md](../../../products/api-message-design.md) for the messages and [products/erd.md](../../../products/erd.md) for the database.

## Quick Start

Needs Node.js 24, and RabbitMQ to receive events (`docker compose up -d rabbitmq` in `code/backend`).

```bash
cp .env.example .env
npm install
npm run prisma:migrate
npm run dev
```

## Scripts

```bash
npm run dev             # Start with hot reload
npm run build           # Compile TypeScript
npm start               # Run compiled build
npm test                # Run the Jest tests (each test file uses its own SQLite file in data/)
npm run lint            # Run ESLint
npm run prisma:migrate  # Apply migrations locally; after a schema change it creates a new one
npm run prisma:seed     # Add 1,000 open test orders; for another number: npm run prisma:seed -- 50
```

`prisma:seed` (US-CT-15) adds its orders to the database in `DATABASE_URL`, on top of what is there. To keep your own data apart, give `DATABASE_URL` in `.env` another file first and run `npm run prisma:migrate`. It sends no messages to the partners and no emails.

## After a restart

No event is lost while the Control Tower is down (US-CT-40): RabbitMQ keeps the events in its durable queues, and after a restart the Control Tower handles them one at a time, in the order they were sent (`prefetch` in `src/server.ts`, shared by both queues). A message that arrives again, because the Control Tower went down before it acked it, is skipped: its `event_id` is already in the event log (US-CT-41). The log shows it as info, `Skipped duplicate event <event_id> (<event_type>): already handled`, not as an error (US-CT-39).

## Without RabbitMQ

The Control Tower also starts while RabbitMQ is not available (US-CT-40 AC5): the overview shows the saved orders, and the log shows `RabbitMQ is not available, trying again in 5 seconds` until it is connected. Actions of the employee, such as sending a message to a partner, are saved and sent after that.

When RabbitMQ stops while the Control Tower is running, the service stops too. Docker starts it again, and it then waits for RabbitMQ in the same way.

## Events that keep failing

When an event can't be processed, the Control Tower tries 3 more times, 1 second apart; the events after it wait, so the order is kept. If it still fails, it moves to the queue `control-tower.dead-letter` and the next events continue (US-CT-40 AC4). The log shows `Could not process event, message moved to "control-tower.dead-letter"` with the error.

To look at these events, open the queue in RabbitMQ (http://localhost:15672, "Get messages"): the header `reason` says what went wrong. To process one again, publish its payload to the queue `control-tower.events`.

## Adding an event type

The partner services don't change (US-CT-42): the Control Tower already receives every event on the exchange `gifts4u.events`. As long as a new event has no handler, it is only saved in the event log and the log shows `No handler for event type <event_type>: saved in the event log only`.

1. **Contract:** add the message to [products/api-message-design.md](../../../products/api-message-design.md), with its sender, receivers and fields.
2. **Schema:** add a Zod schema for the fields the Control Tower uses to `src/events.ts`.
3. **Handler:** add one line to `handlers` in `src/handlers.ts`. Reuse `setStatus`, `handleException` or `saveOnly` when one fits; otherwise write a new handler that checks the data with the Zod schema.
4. **Test:** send the event through `handleEvent` in a test and check the database, like `tests/printEvents.test.ts`.
5. **Label:** add a readable name to `EVENT_LABELS` in `code/frontend/control-tower/src/lib/events.ts`. Without it, the timeline shows the event type itself.

The handler only gets events that arrive after it was added. An earlier event is already in the event log, so sending it again is skipped as a duplicate, unless it gets a new `event_id`.

Only when the event needs one:

- **New order status:** add it to `OrderStatus` in `prisma/schema.prisma`, in its place in the happy flow, and run `npm run prisma:generate`. Also add it to `STATUS` in `code/frontend/control-tower/src/lib/status.ts` and to `tests/happyFlow.test.ts`.
- **New first word**, such as `invoice` in `invoice.sent`: add it to `EventCategory` in `prisma/schema.prisma` and run `npm run prisma:generate`. Without it, the event gets the category `OTHER`.

## Lead time alerts

A minute after the start and then every hour, the Control Tower checks the open orders (US-CT-29). The minute gives it time to handle the events that waited in RabbitMQ, so an order that was delivered in the meantime gets no alert. An order that takes more than 20% longer than promised gets one alert on the Notifications page. The time starts when the customer placed the order (`placed_at`).

## Emails

When an issue hits B2B orders, the Control Tower waits 30 seconds and then sends one email to `B2B_EMAIL_TO` listing every B2B order with that issue, with its urgency and its returns as follow-up complaints.

When the employee flags an order, the Control Tower sends an email to `FLAG_EMAIL_TO` right away, with the order number, the issue and the responsible partner. When the email can't be sent, the order stays flagged and the log shows why.

When the employee sends a message to a partner about an order, the Control Tower emails it to the contact address of that partner: `PARTNER_EMAIL_WAREHOUSE`, `PARTNER_EMAIL_PRINTZ`, `PARTNER_EMAIL_DHL` or `PARTNER_EMAIL_HK_EXPORT`. When the email can't be sent, nothing is saved and the employee can try again.

In development Mailpit catches these emails (`docker compose up -d mailpit` in `code/backend`); read them on http://localhost:8025.
