/** A valid body of `POST /orders` for one mug with `quantity`. */
export const orderBody = (quantity = 1) => ({
  items: [{ sku: 'MUG-WHT-330ML-001', quantity }],
  delivery_address: { street: 'Edisonweg 4', postal_code: '4382 NW', city: 'Vlissingen', country: 'NL' },
  payment_method: 'IDEAL',
  guest: { email: 'sam@example.com', full_name: 'Sam de Vries' },
});
