import axios from 'axios';
import { apiUrl } from './session.ts';

/**
 * The secret stands after the "#". Browsers never send that part to a server, so it cannot end up in
 * a log. "t" is the moment to start at, in seconds.
 */
export function sharedLink(token: string, seconds = 0): string {
  return `${window.location.origin}/shared${seconds > 0 ? `?t=${seconds}` : ''}#${token}`;
}

/** Requests of someone with a link. No login and no cookie are involved. */
export function createSharedApi(token: string) {
  return axios.create({
    baseURL: `${apiUrl}/api/shared`,
    timeout: 15_000,
    headers: { Authorization: `Share ${token}` },
  });
}
