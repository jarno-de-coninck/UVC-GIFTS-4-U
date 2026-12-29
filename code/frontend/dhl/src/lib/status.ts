/**
 * Readable label per shipment status (products/api-specification.md, Shipment).
 * The label is text, so a status never relies on colour alone.
 */
export const STATUS = {
  REGISTERED: 'Registered',
  PICKED_UP: 'Picked up',
  IN_TRANSIT: 'In transit',
  DELIVERED: 'Delivered',
  DELAYED: 'Delayed',
  FAILED: 'Failed'
} as const;

/** The status of a shipment, as `status` in the API. */
export type ShipmentStatus = keyof typeof STATUS;

/** Readable label per leg. */
export const LEG = {
  SUPPLIER_TO_WAREHOUSE: 'Hong Kong → warehouse',
  WAREHOUSE_TO_PRINTZ: 'Warehouse → PRINTZ',
  PRINTZ_TO_CUSTOMER: 'PRINTZ → customer',
  CUSTOMER_TO_WAREHOUSE: 'Customer → warehouse'
} as const;

/** The leg of a shipment, as `leg` in the API. */
export type TransportLeg = keyof typeof LEG;

/** What the reference ID of a shipment belongs to. */
export const REFERENCE = {
  ORDER: 'Order',
  RESTOCK_ORDER: 'Restock order',
  RETURN: 'Return'
} as const;

/** The reference type of a shipment, as `reference_type` in the API. */
export type ReferenceType = keyof typeof REFERENCE;

/** Readable van type for the van estimate; the API can add types, so an unknown one is shown as it is. */
export const vanLabel = (vanType: string) => vanType.toLowerCase().replaceAll('_', ' ');
