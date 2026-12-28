export type AppErrorCode =
  | 'invalid_input'
  | 'invalid_credentials'
  | 'not_authenticated'
  | 'wrong_origin'
  | 'email_taken'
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
