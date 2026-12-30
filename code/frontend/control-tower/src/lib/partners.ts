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

/** The names of the partners an issue can be assigned to: the companies that can solve it (US-CT-31). */
export const ASSIGNABLE_PARTNERS: string[] = [PARTNER_NAMES.WAREHOUSE, PARTNER_NAMES.PRINTZ, PARTNER_NAMES.DHL, PARTNER_NAMES.HK_EXPORT];

/**
 * The assignee as it is saved: without extra spaces, and a partner always with its official name,
 * so " printz" and "PRINTZ" are the same assignee. A person's name stays as it was typed.
 */
export function cleanAssignee(typed: string): string {
  const name = typed.trim().replace(/\s+/g, ' ');
  return ASSIGNABLE_PARTNERS.find((partner) => partner.toLowerCase() === name.toLowerCase()) ?? name;
}
