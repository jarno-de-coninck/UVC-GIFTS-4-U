/** Stands in for `$app/state`: the URL doesn't exist in a unit test. Reactive, like the real one. */
export const page = $state<{ params: { sku: string }; route: { id: string | null } }>({
  params: { sku: 'MUG-WHT-330ML-001' },
  route: { id: '/' }
});
