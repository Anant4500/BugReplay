import {
  authResponseSchema,
  loginSchema,
  PASSWORD_MIN_LENGTH,
  registerSchema,
  type Credentials,
} from '@bugreplay/shared';
import { Link } from 'react-router';
import { AuthFrame } from '../components/AuthFrame.tsx';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { authApi } from '../lib/api.ts';
import { areEmailsOn, isRegistrationOpen } from '../lib/config.ts';
import { signedIn } from '../lib/session.ts';

const content = {
  login: {
    schema: loginSchema,
    title: 'Log in',
    submit: 'Log in',
    pending: 'Logging in…',
    autoComplete: 'current-password',
    other: { text: 'New to BugReplay?', link: 'Create an account', to: '/register' },
  },
  register: {
    schema: registerSchema,
    title: 'Create an account',
    submit: 'Create account',
    pending: 'Creating account…',
    autoComplete: 'new-password',
    other: { text: 'Already have an account?', link: 'Log in', to: '/login' },
  },
} as const;

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const text = content[mode];

  async function send(credentials: Credentials) {
    const { data } = await authApi.post<unknown>(`/${mode}`, credentials);
    // The router sees the new session and opens the home page.
    signedIn(authResponseSchema.parse(data));
  }

  return (
    <AuthFrame title={text.title}>
      <div className="mt-7">
        <FieldsForm
          fields={[
            { name: 'email', label: 'Email', type: 'email', autoComplete: 'username' },
            {
              name: 'password',
              label: 'Password',
              type: 'password',
              autoComplete: text.autoComplete,
              ...(mode === 'register' && { hint: `At least ${PASSWORD_MIN_LENGTH} characters` }),
            },
          ]}
          schema={text.schema}
          submitLabel={text.submit}
          pendingLabel={text.pending}
          onSave={send}
        />
      </div>
      {mode === 'login' && areEmailsOn && (
        <p className="mt-6">
          <Link to="/forgot-password" className="font-medium text-ink underline">
            Forgot your password?
          </Link>
        </p>
      )}
      {(isRegistrationOpen || mode === 'register') && (
        <p className="mt-6 text-soft">
          {text.other.text}{' '}
          <Link to={text.other.to} className="font-medium text-ink underline">
            {text.other.link}
          </Link>
        </p>
      )}
    </AuthFrame>
  );
}
