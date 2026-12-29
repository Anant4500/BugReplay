interface ShopConfig {
  projectKey: string;
  apiUrl: string;
  dashboardUrl: string;
}

declare global {
  interface Window {
    /** Set by /config.js, before the shop starts. */
    harbourConfig?: Partial<ShopConfig>;
  }
}

const { PROJECT_KEY, API_URL, DASHBOARD_URL } = import.meta.env;

export const config: ShopConfig = {
  projectKey: PROJECT_KEY,
  apiUrl: API_URL,
  dashboardUrl: DASHBOARD_URL,
  ...window.harbourConfig,
};
