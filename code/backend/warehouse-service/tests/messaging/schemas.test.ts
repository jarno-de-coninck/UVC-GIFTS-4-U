import { describe, it, expect } from '@jest/globals';
import { WarehouseEvent } from '../../src/messaging/schemas.js';

const EVENT_ID = '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11';
const ORDER_ID = 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21';
const RESTOCK_ID = 'b2c3d4e5-1f4c-4d55-8a8e-0e8c6b2f9d22';
const ACTION_ID = 'c3d4e5f6-1f4c-4d55-8a8e-0e8c6b2f9d23';
const OTHER_ID = 'd4e5f6a7-1f4c-4d55-8a8e-0e8c6b2f9d24';
const NOW = '2026-12-07T14:00:00Z';

const ADDRESS = {
  street: 'Dorpsstraat 12',
  postal_code: '1234 AB',
  city: 'Utrecht',
  country: 'NL',
};

function baseEnvelope(event_type: string, correlation_id: string) {
  return {
    event_id: EVENT_ID,
    event_type,
    event_version: 1 as const,
    occurred_at: NOW,
    producer: 'WAREHOUSE' as const,
    correlation_id,
  };
}

describe('WarehouseEvent schemas', () => {
  it('accepts all valid warehouse events from the message design', () => {
    const validEvents = [
      {
        ...baseEnvelope('stock.reserved', ORDER_ID),
        data: {
          order_id: ORDER_ID,
          is_priority: true,
          items: [{ reservation_id: OTHER_ID, sku: 'MUG-WHT-330ML-001', quantity: 5 }],
        },
      },
      {
        ...baseEnvelope('stock.out_of_stock', ORDER_ID),
        data: {
          order_id: ORDER_ID,
          sku: 'MUG-WHT-330ML-001',
          quantity_requested: 10,
          quantity_available: 0,
          restock_order_id: RESTOCK_ID,
          exception: {
            exception_type: 'OUT_OF_STOCK',
            problem_dimension: 'QUANTITY',
            reason: 'Not enough stock for MUG-WHT-330ML-001',
          },
        },
      },
      {
        ...baseEnvelope('stock.level_changed', ORDER_ID),
        data: {
          sku: 'MUG-WHT-330ML-001',
          product_name: 'Ceramic Mug',
          quantity_on_hand: 100,
          quantity_reserved: 25,
          quantity_available: 75,
          reorder_point: 30,
          physical_store_stock: 10,
          quantity_delta: -25,
        },
      },
      {
        ...baseEnvelope('restock.ordered', RESTOCK_ID),
        data: {
          restock_order_id: RESTOCK_ID,
          sku: 'MUG-WHT-330ML-001',
          quantity_ordered: 200,
          trigger_type: 'AUTOMATIC',
          requested_delivery_date: '2026-12-21T14:00:00Z',
        },
      },
      {
        ...baseEnvelope('restock.ordered', RESTOCK_ID),
        data: {
          restock_order_id: RESTOCK_ID,
          sku: 'MUG-WHT-330ML-001',
          quantity_ordered: 100,
          trigger_type: 'MANUAL',
          requested_delivery_date: '2026-12-21T14:00:00Z',
          action_id: ACTION_ID,
        },
      },
      {
        ...baseEnvelope('restock.received', RESTOCK_ID),
        data: {
          restock_order_id: RESTOCK_ID,
          sku: 'MUG-WHT-330ML-001',
          quantity_received: 150,
          is_complete: false,
        },
      },
      {
        ...baseEnvelope('return.received', ORDER_ID),
        data: {
          return_id: OTHER_ID,
          order_id: ORDER_ID,
          sku: 'MUG-WHT-330ML-001',
          quantity: 1,
          restocked: true,
        },
      },
      {
        ...baseEnvelope('print.requested', ORDER_ID),
        data: {
          print_job_id: OTHER_ID,
          order_id: ORDER_ID,
          order_number: 'G4U-2026-000123',
          is_priority: false,
          is_reprint: false,
          items: [
            {
              order_item_id: ACTION_ID,
              sku: 'MUG-WHT-330ML-001',
              quantity: 2,
              personalisation: { type: 'TEXT', text: 'Happy Birthday' },
            },
          ],
          ship_to: ADDRESS,
          required_ready_date: '2026-12-10T17:00:00Z',
        },
      },
      {
        ...baseEnvelope('transport.requested', ORDER_ID),
        data: {
          request_id: OTHER_ID,
          leg: 'WAREHOUSE_TO_PRINTZ',
          reference_type: 'ORDER',
          reference_id: ORDER_ID,
          origin: ADDRESS,
          destination: { ...ADDRESS, city: 'Eindhoven' },
          parcel: { weight_kg: 3.5, volume_cm3: 4200 },
          is_priority: true,
          requested_pickup_date: '2026-12-08T09:00:00Z',
        },
      },
    ];

    for (const event of validEvents) {
      expect(WarehouseEvent.safeParse(event).success).toBe(true);
    }
  });

  it('rejects manual restock.ordered without action_id', () => {
    const result = WarehouseEvent.safeParse({
      ...baseEnvelope('restock.ordered', RESTOCK_ID),
      data: {
        restock_order_id: RESTOCK_ID,
        sku: 'MUG-WHT-330ML-001',
        quantity_ordered: 50,
        trigger_type: 'MANUAL',
        requested_delivery_date: '2026-12-21T14:00:00Z',
      },
    });

    expect(result.success).toBe(false);
  });

  it('rejects restock.ordered when correlation_id does not match restock_order_id', () => {
    const result = WarehouseEvent.safeParse({
      ...baseEnvelope('restock.ordered', ORDER_ID),
      data: {
        restock_order_id: RESTOCK_ID,
        sku: 'MUG-WHT-330ML-001',
        quantity_ordered: 50,
        trigger_type: 'AUTOMATIC',
        requested_delivery_date: '2026-12-21T14:00:00Z',
      },
    });

    expect(result.success).toBe(false);
  });

  it('rejects wrong producer or wrong event_version', () => {
    const wrongProducer = WarehouseEvent.safeParse({
      ...baseEnvelope('restock.received', RESTOCK_ID),
      producer: 'HK_EXPORT',
      data: {
        restock_order_id: RESTOCK_ID,
        sku: 'MUG-WHT-330ML-001',
        quantity_received: 10,
        is_complete: true,
      },
    });
    const wrongVersion = WarehouseEvent.safeParse({
      ...baseEnvelope('restock.received', RESTOCK_ID),
      event_version: 2,
      data: {
        restock_order_id: RESTOCK_ID,
        sku: 'MUG-WHT-330ML-001',
        quantity_received: 10,
        is_complete: true,
      },
    });

    expect(wrongProducer.success).toBe(false);
    expect(wrongVersion.success).toBe(false);
  });

  it('rejects stock.level_changed when quantity_available does not match on_hand minus reserved', () => {
    const result = WarehouseEvent.safeParse({
      ...baseEnvelope('stock.level_changed', ORDER_ID),
      data: {
        sku: 'MUG-WHT-330ML-001',
        product_name: 'Ceramic Mug',
        quantity_on_hand: 50,
        quantity_reserved: 10,
        quantity_available: 45,
        reorder_point: 20,
        physical_store_stock: 5,
        quantity_delta: -5,
      },
    });

    expect(result.success).toBe(false);
  });

  it('rejects print.requested reprint without action_id or invalid personalisation', () => {
    const missingAction = WarehouseEvent.safeParse({
      ...baseEnvelope('print.requested', ORDER_ID),
      data: {
        print_job_id: OTHER_ID,
        order_id: ORDER_ID,
        order_number: 'G4U-2026-000123',
        is_priority: true,
        is_reprint: true,
        items: [{ order_item_id: ACTION_ID, sku: 'MUG-WHT-330ML-001', quantity: 1 }],
        ship_to: ADDRESS,
        required_ready_date: '2026-12-10T17:00:00Z',
      },
    });
    const missingLogoUrl = WarehouseEvent.safeParse({
      ...baseEnvelope('print.requested', ORDER_ID),
      data: {
        print_job_id: OTHER_ID,
        order_id: ORDER_ID,
        order_number: 'G4U-2026-000123',
        is_priority: false,
        is_reprint: false,
        items: [
          {
            order_item_id: ACTION_ID,
            sku: 'MUG-WHT-330ML-001',
            quantity: 1,
            personalisation: { type: 'LOGO' },
          },
        ],
        ship_to: ADDRESS,
        required_ready_date: '2026-12-10T17:00:00Z',
      },
    });

    expect(missingAction.success).toBe(false);
    expect(missingLogoUrl.success).toBe(false);
  });

  it('rejects transport.requested for non-warehouse legs', () => {
    const result = WarehouseEvent.safeParse({
      ...baseEnvelope('transport.requested', ORDER_ID),
      data: {
        request_id: OTHER_ID,
        leg: 'SUPPLIER_TO_WAREHOUSE',
        reference_type: 'ORDER',
        reference_id: ORDER_ID,
        origin: ADDRESS,
        destination: ADDRESS,
        parcel: { weight_kg: 1, volume_cm3: 500 },
        is_priority: false,
        requested_pickup_date: '2026-12-08T09:00:00Z',
      },
    });

    expect(result.success).toBe(false);
  });
});
