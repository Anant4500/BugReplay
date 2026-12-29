/** An address as people read it, without "https://" and a lonely "/" at the end. */
export const shortUrl = (url: string): string =>
  url.replace(/^https?:\/\//i, '').replace(/^([^/]+)\/$/, '$1') || 'Unknown page';

/** Only the part after the website's name, such as "/cart". */
export const pathOf = (url: string): string => URL.parse(url)?.pathname ?? shortUrl(url);
