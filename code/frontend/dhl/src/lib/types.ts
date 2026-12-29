import type { ReferenceType, ShipmentStatus, TransportLeg } from './status.js';

/** The Shipment resource of the DHL API (products/api-specification.md), only the fields this frontend uses. */
export type Shipment = {
  shipment_id: string;
  tracking_number: string;
  leg: TransportLeg;
  reference_type: ReferenceType;
  /** The order_id, restock_order_id or return_id */
  reference_id: string;
  status: ShipmentStatus;
  van_type: string;
  van_count: number;
  /** ISO 8601 timestamp, for example `2026-12-16T10:00:00.000Z` */
  expected_delivery_date: string;
};
