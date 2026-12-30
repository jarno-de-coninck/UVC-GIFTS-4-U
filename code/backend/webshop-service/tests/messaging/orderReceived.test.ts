import { describe, it, expect } from '@jest/globals';
import { OrderReceivedEvent } from '../../src/messaging/schemas.js';
import { validOrderReceived } from './fixtures.js';

const accepts = (event: unknown) => OrderReceivedEvent.safeParse(event).success;
const withData = (data: object) => ({ ...validOrderReceived, data: { ...validOrderReceived.data, ...data } });
const withPersonalisation = (personalisation?: object) =>
  withData({ items: [{ ...validOrderReceived.data.items[0], personalisation }] });

describe('OrderReceivedEvent (US-WS-11 AC3)', () => {
  it('accepts the order of a private customer, with and without personalisation', () => {
    expect(accepts(validOrderReceived)).toBe(true);
    expect(accepts(withPersonalisation(undefined))).toBe(true);
    expect(accepts(withPersonalisation({ type: 'PHOTO', asset_url: '/uploads/photo.png' }))).toBe(true);
  });

  it('accepts a business order with a company name and priority', () => {
    expect(accepts(withData({ customer_type: 'B2B', company_name: 'Bakkerij de Vries', is_priority: true }))).toBe(true);
  });

  it.each([
    ['a business order without a company name', withData({ customer_type: 'B2B', is_priority: true })],
    ['a private order with priority', withData({ is_priority: true })],
    ['an order without items', withData({ items: [] })],
    ['a TEXT without text', withPersonalisation({ type: 'TEXT' })],
    ['a LOGO without asset_url', withPersonalisation({ type: 'LOGO', text: 'x' })],
    ['another producer', { ...validOrderReceived, producer: 'WAREHOUSE' }],
    ['a correlation_id that is not the order_id', { ...validOrderReceived, correlation_id: validOrderReceived.event_id }]
  ])('refuses %s', (_name, event) => {
    expect(accepts(event)).toBe(false);
  });
});
