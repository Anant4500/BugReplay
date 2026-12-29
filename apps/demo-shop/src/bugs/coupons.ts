import type { Order } from '../shop.ts';

/**
 * BROKEN ON PURPOSE. One coupon has a wrong field name, "percentage" instead of "percent". A cast hides that
 * from TypeScript, so the total becomes undefined, and paying fails later in another function.
 */
const coupons = [
  { code: 'HARBOUR5', percent: 5 },
  { code: 'SUMMER20', percentage: 20 },
] as { code: string; percent: number }[];

export function applyCoupon(order: Order, code: string): Order | null {
  const coupon = coupons.find((item) => item.code === code.trim().toUpperCase());
  if (!coupon) return null;
  if (coupon.percent === undefined) console.warn('This coupon has no discount');
  return { ...order, total: coupon.percent && order.total * (1 - coupon.percent / 100) };
}

export function pay(order: Order): string {
  return `You would have paid €${order.total.toFixed(2)}`;
}
