export type AppErrorCode =
  | 'invalid_input'
  | 'invalid_credentials'
  | 'not_authenticated'
  | 'wrong_origin'
  | 'email_taken'
  | 'registration_closed'
  | 'wrong_password'
  | 'link_expired'
  | 'not_found'
  | 'owner_only'
  | 'project_limit'
  | 'user_not_found'
  | 'already_member'
  | 'cannot_remove_owner'
  | 'invalid_key'
  | 'origin_not_allowed'
  | 'daily_limit'
  | 'too_large'
  | 'invalid_batch'
  | 'session_taken'
  | 'rate_limited';

/** An expected problem that the client may see. Services throw it without knowing about HTTP. */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly fields: Record<string, string> | undefined;

  constructor(code: AppErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.fields = fields;
  }
}
