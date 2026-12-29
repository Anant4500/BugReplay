/**
 * BROKEN ON PURPOSE. The list from the warehouse has no entry for size 45, and the code trusts that every
 * size has one. The page itself never notices: the button simply does nothing.
 */
const stock: Record<string, { pairs: number }> = {
  '40': { pairs: 3 },
  '41': { pairs: 8 },
  '42': { pairs: 12 },
  '43': { pairs: 6 },
  '44': { pairs: 2 },
};

export function isInStock(size: string): boolean {
  return stock[size]!.pairs > 0;
}
