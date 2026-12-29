export interface Shoe {
  id: string;
  name: string;
  text: string;
  price: number;
  shape: 'runner' | 'boot' | 'loafer';
  color: string;
}

export const shoes: Shoe[] = [
  {
    id: 'dockside',
    name: 'Dockside runner',
    text: 'Light, with a sole that holds on wet wood.',
    price: 89,
    shape: 'runner',
    color: '#1f4d40',
  },
  {
    id: 'breakwater',
    name: 'Breakwater boot',
    text: 'Waterproof up to the ankle, warm down to minus ten.',
    price: 149,
    shape: 'boot',
    color: '#8a4b2a',
  },
  {
    id: 'ferry',
    name: 'Ferry loafer',
    text: 'Off in a second, and good enough for the captain.',
    price: 99,
    shape: 'loafer',
    color: '#2d4a73',
  },
  {
    id: 'gull',
    name: 'Gull runner',
    text: 'For long walks where the wind comes from the front.',
    price: 95,
    shape: 'runner',
    color: '#a33f35',
  },
  {
    id: 'pier',
    name: 'Pier boot',
    text: 'Short, wide, and easy to clean after low tide.',
    price: 129,
    shape: 'boot',
    color: '#41474f',
  },
  {
    id: 'lighthouse',
    name: 'Lighthouse loafer',
    text: 'Bright enough to be found again in any hallway.',
    price: 109,
    shape: 'loafer',
    color: '#a87412',
  },
];

export const SIZES = ['40', '41', '42', '43', '44', '45'];

export interface CartItem {
  shoeId: string;
  size: string;
}

export interface Order {
  shoes: number;
  delivery: number;
  total: number;
}

const DELIVERY = 4.9;
const CART_KEY = 'harbour-cart';

export const findShoe = (id: string | null): Shoe | undefined =>
  shoes.find((shoe) => shoe.id === id);

export const formatPrice = (price: number): string => `€${price.toFixed(2)}`;

/** The cart lasts as long as the tab. Anything unreadable counts as an empty cart. */
export function readCart(): CartItem[] {
  try {
    const items = JSON.parse(sessionStorage.getItem(CART_KEY) ?? '[]') as CartItem[];
    return Array.isArray(items) ? items.filter(({ shoeId }) => findShoe(shoeId)) : [];
  } catch {
    return [];
  }
}

export function saveCart(items: CartItem[]): void {
  try {
    sessionStorage.setItem(CART_KEY, JSON.stringify(items));
  } catch {
    // Storage can be blocked. The cart is then empty on the next page.
  }
}

export function createOrder(items: CartItem[]): Order {
  const sum = items.reduce((total, { shoeId }) => total + (findShoe(shoeId)?.price ?? 0), 0);
  return { shoes: sum, delivery: DELIVERY, total: sum + DELIVERY };
}
