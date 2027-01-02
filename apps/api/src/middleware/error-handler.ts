import type { ErrorResponse } from '@bugreplay/shared';
import type { ErrorRequestHandler } from 'express';
import { AppError, type AppErrorCode } from '../lib/app-error.ts';
import { toLogText } from '../lib/error-log.ts';

const statusByCode: Record<AppErrorCode, number> = {
  invalid_input: 400,
  invalid_credentials: 401,
  not_authenticated: 401,
  wrong_origin: 403,
  owner_only: 403,
  registration_closed: 403,
  // Not 401: the login is fine, so the dashboard must not try to renew it.
  wrong_password: 400,
  link_expired: 400,
  not_found: 404,
  user_not_found: 404,
  email_taken: 409,
  project_limit: 409,
  already_member: 409,
  cannot_remove_owner: 409,
  // The SDK stops on 401 and 403, skips a batch on 400, 409 and 413, and tries again on 429.
  invalid_key: 401,
  origin_not_allowed: 403,
  daily_limit: 403,
  too_large: 413,
  invalid_batch: 400,
  session_taken: 409,
  rate_limited: 429,
};

/** Express's body parser marks bad requests with a 4xx status, such as 413 for a huge body. */
function bodyParserStatus(error: unknown): number | undefined {
  if (!(error instanceof Error) || !('status' in error) || !('type' in error)) return undefined;
  const { status } = error;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

export const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    const body: ErrorResponse = { error: error.message, code: error.code };
    if (error.fields) body.fields = error.fields;
    res.status(statusByCode[error.code]).json(body);
    return;
  }

  const status = bodyParserStatus(error);
  if (status) {
    // Not logged: this error carries the raw body, which may contain a password.
    const message = status === 413 ? 'Request is too large' : 'Request body is not valid';
    res.status(status).json({ error: message, code: 'invalid_input' } satisfies ErrorResponse);
    return;
  }

  // Express throws this for an address with a broken code, such as "%E0%A4%A".
  if (error instanceof URIError) {
    const body: ErrorResponse = { error: 'The address is not valid', code: 'invalid_input' };
    res.status(400).json(body);
    return;
  }

  // The details stay in the server log. Clients only get a general message.
  console.error(toLogText(error));
  res.status(500).json({ error: 'Internal server error' } satisfies ErrorResponse);
};
