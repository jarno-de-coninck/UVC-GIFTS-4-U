import { describe, it, expect } from '@jest/globals';
import { StockLevelChangedEvent } from '../../src/messaging/schemas.js';
import { validStockLevelChanged } from './fixtures.js';

describe('StockLevelChangedEvent', () => {
  it('accepts a valid stock.level_changed', () => {
    expect(StockLevelChangedEvent.safeParse(validStockLevelChanged).success).toBe(true);
  });

  it('accepts a causation_id and ignores fields it does not know (new optional fields need no new version)', () => {
    const result = StockLevelChangedEvent.safeParse({
      ...validStockLevelChanged,
      causation_id: '0e9b1c44-73d2-4f0a-b6a1-9f3c2d8e7a10',
      data: { ...validStockLevelChanged.data, new_optional_field: 'x' },
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ['a wrong event_type', { event_type: 'stock.reserved' }],
    ['another producer', { producer: 'HK_EXPORT' }],
    ['an unknown event_version', { event_version: 2 }],
    ['an event_id that is not a uuid', { event_id: 'not-a-uuid' }],
    ['an occurred_at that is not a timestamp', { occurred_at: 'yesterday' }],
  ])('rejects %s', (_name, change) => {
    expect(StockLevelChangedEvent.safeParse({ ...validStockLevelChanged, ...change }).success).toBe(false);
  });

  it.each([
    ['a missing sku', { sku: undefined }],
    ['an empty sku', { sku: '' }],
    ['a negative quantity_available', { quantity_available: -1, quantity_on_hand: 0, quantity_reserved: 1 }],
    ['a quantity_available that is not a whole number', { quantity_available: 179.5 }],
    ['a quantity_available that is not on hand minus reserved', { quantity_available: 150 }],
  ])('rejects %s in data', (_name, change) => {
    const event = { ...validStockLevelChanged, data: { ...validStockLevelChanged.data, ...change } };

    expect(StockLevelChangedEvent.safeParse(event).success).toBe(false);
  });
});
