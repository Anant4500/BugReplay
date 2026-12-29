import { createHash, randomBytes } from 'node:crypto';

/** 32 random bytes, so a token cannot be guessed. */
export const newShareToken = () => randomBytes(32).toString('base64url');

/** Only this is saved. Whoever reads the database cannot open a link with it. */
export const hashShareToken = (token: string) => createHash('sha256').update(token).digest('hex');
