const chf = new Intl.NumberFormat('de-CH', {
  style: 'currency',
  currency: 'CHF',
});

/** "CHF 12.90" from 1290 rappen. */
export function formatPrice(rappen: number): string {
  return chf.format(rappen / 100);
}
