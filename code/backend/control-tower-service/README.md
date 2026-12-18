# control-tower-service

The Control Tower follows every order through the supply chain. For now it receives `order.received` events from the webshop over RabbitMQ and saves each order with its customer type, its SKUs, its promised delivery date and status `ORDER_RECEIVED`. See [products/api-message-design.md](../../../products/api-message-design.md) for the messages and [products/erd.md](../../../products/erd.md) for the database.

## Quick Start

Needs Node.js 24 and a running RabbitMQ (`docker compose up -d rabbitmq` in `code/backend`).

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
```

## After a restart

No event is lost while the Control Tower is down (US-CT-40): RabbitMQ keeps the events in its durable queues, and after a restart the Control Tower handles them one at a time, in the order they were sent (`prefetch(1)` in `src/server.ts`). A message that arrives again, because the Control Tower went down before it acked it, is skipped: its `event_id` is already in the event log (US-CT-41). The log shows it as info, `Skipped duplicate event <event_id> (<event_type>): already handled`, not as an error (US-CT-39).

## Lead time alerts

A minute after the start and then every hour, the Control Tower checks the open orders (US-CT-29). The minute gives it time to handle the events that waited in RabbitMQ, so an order that was delivered in the meantime gets no alert. An order that takes more than 20% longer than promised gets one alert on the Notifications page. The time starts when the customer placed the order (`placed_at`).

## Emails

When an issue hits B2B orders, the Control Tower waits 30 seconds and then sends one email to `B2B_EMAIL_TO` listing every B2B order with that issue, with its urgency and its returns as follow-up complaints.

When the employee flags an order, the Control Tower sends an email to `FLAG_EMAIL_TO` right away, with the order number, the issue and the responsible partner. When the email can't be sent, the order stays flagged and the log shows why.

In development Mailpit catches these emails (`docker compose up -d mailpit` in `code/backend`); read them on http://localhost:8025.
