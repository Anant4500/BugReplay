interface RuntimeConfig {
  demoShopUrl?: string;
  /** "closed" if only invited people can create an account. */
  registration?: string;
  /** "on" if a mail server is set. */
  emails?: string;
}

declare global {
  interface Window {
    /** Set by /config.js, before the app starts. */
    bugreplayConfig?: RuntimeConfig;
  }
}

const config = window.bugreplayConfig ?? {};
const { VITE_API_URL, VITE_DEMO_SHOP_URL } = import.meta.env as Record<string, string | undefined>;

/** In production, the API has the same address as the dashboard. */
export const apiUrl =
  VITE_API_URL === 'same-origin'
    ? window.location.origin
    : (VITE_API_URL ?? 'http://localhost:4000');

/** Undefined if there is no demo shop. */
export const demoShopUrl = config.demoShopUrl || VITE_DEMO_SHOP_URL || undefined;

export const isRegistrationOpen = config.registration !== 'closed';

/** In development, there is no setting, and Mailpit catches every email. */
export const areEmailsOn = (config.emails ?? 'on') === 'on';
