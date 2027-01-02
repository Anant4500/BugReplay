import { errorResponseSchema, type ErrorResponse } from '@bugreplay/shared';
import axios, { isAxiosError, type InternalAxiosRequestConfig } from 'axios';
import { apiUrl } from './config.ts';
import { getAccessToken, refreshSession } from './session.ts';

/** For requests that need a login. An expired access token is renewed once, then retried. */
export const api = axios.create({ baseURL: apiUrl, timeout: 15_000 });

type RetriableConfig = InternalAxiosRequestConfig & { retried?: boolean };

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

api.interceptors.response.use(undefined, async (error: unknown) => {
  const config = isAxiosError(error) ? (error.config as RetriableConfig | undefined) : undefined;
  if (!isAxiosError(error) || error.response?.status !== 401 || !config || config.retried) {
    throw error;
  }
  config.retried = true;
  const token = await refreshSession();
  if (!token) throw error;
  return api(config);
});

/** For register, login and logout, which use the cookie and not the access token. */
export const authApi = axios.create({
  baseURL: `${apiUrl}/api/auth`,
  withCredentials: true,
  timeout: 15_000,
});

export function toErrorResponse(error: unknown): ErrorResponse {
  if (isAxiosError(error)) {
    const parsed = errorResponseSchema.safeParse(error.response?.data);
    if (parsed.success) return parsed.data;
    if (!error.response) return { error: 'Cannot reach the server. Check your connection.' };
  }
  return { error: 'Something went wrong. Please try again.' };
}
