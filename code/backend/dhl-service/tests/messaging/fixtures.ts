/**
 * Valid examples of the events DHL publishes, following the API Message Design.
 *
 * Tests copy one and break a single field, so each test shows exactly which
 * field makes an event invalid.
 *
 * @module tests/messaging/fixtures
 */
const ORDER_ID = 'a3b1e6d0-1f4c-4d55-8a8e-0e8c6b2f9d21';

/** `shipment.registered` for a shipment from PRINTZ to the customer. */
export const shipmentRegistered = () => ({
  event_id: '5f0c3a52-8a1e-4c7e-9a0e-2b1d7c9e4f11',
  event_type: 'shipment.registered',
  event_version: 1,
  occurred_at: '2026-12-11T14:00:00.000Z',
  producer: 'DHL',
  correlation_id: ORDER_ID,
  causation_id: '0e9b1c44-73d2-4f0a-b6a1-9f3c2d8e7a10',
  data: {
    shipment_id: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a',
    tracking_number: 'DHL-K7QW2M9XRT',
    request_id: '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    leg: 'PRINTZ_TO_CUSTOMER',
    reference_type: 'ORDER',
    reference_id: ORDER_ID,
    is_redelivery: false,
    expected_delivery_date: '2026-12-14T14:00:00.000Z',
    van_type: 'SMALL_VAN',
    van_count: 1,
  },
});

/** The same shipment one step further, as `/advance` publishes it: no causation_id and no van estimate. */
const statusChange = (eventType: string, extra: Record<string, unknown>) => {
  const registered = shipmentRegistered();
  const { data } = registered;
  return {
    event_id: '6a1d4b63-9b2f-4d8f-8b1f-3c2e8d0f5a22',
    event_type: eventType,
    event_version: 1,
    occurred_at: '2026-12-12T09:00:00.000Z',
    producer: 'DHL',
    correlation_id: registered.correlation_id,
    data: {
      shipment_id: data.shipment_id,
      tracking_number: data.tracking_number,
      request_id: data.request_id,
      leg: data.leg,
      reference_type: data.reference_type,
      reference_id: data.reference_id,
      is_redelivery: data.is_redelivery,
      ...extra,
    },
  };
};

/** `shipment.picked_up` for that shipment. */
export const shipmentPickedUp = () => statusChange('shipment.picked_up', { picked_up_at: '2026-12-12T09:00:00.000Z' });

/** `shipment.in_transit` for that shipment, without the optional `location`. */
export const shipmentInTransit = () => statusChange('shipment.in_transit', {});

/** `shipment.delivered` for that shipment. */
export const shipmentDelivered = () => statusChange('shipment.delivered', { delivered_at: '2026-12-12T09:00:00.000Z' });
