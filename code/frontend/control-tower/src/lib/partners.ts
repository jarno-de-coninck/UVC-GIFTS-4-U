/** Readable name per value of the Partner enum (products/api-message-design.md). */
export const PARTNER_NAMES = {
  WEBSHOP: 'Webshop',
  WAREHOUSE: 'Warehouse',
  PRINTZ: 'PRINTZ',
  DHL: 'DHL',
  HK_EXPORT: 'Hong Kong Novelty Goods',
  CONTROL_TOWER: 'Control Tower'
} as const;

/** A partner in the supply chain, as `responsible_partner` in the API. */
export type Partner = keyof typeof PARTNER_NAMES;
