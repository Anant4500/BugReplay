import {
  authResponseSchema,
  loginSchema,
  PASSWORD_MIN_LENGTH,
  registerSchema,
} from '@bugreplay/shared';
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '../components/Button.tsx';
import { Field } from '../components/Field.tsx';
import { Logo } from '../components/Logo.tsx';
import { StripChart } from '../components/StripChart.tsx';
import { authApi, toErrorResponse } from '../lib/api.ts';
import { isRegistrationOpen } from '../lib/config.ts';
import { exampleVisit } from '../lib/example-visits.ts';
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
  const form = useRef<HTMLFormElement>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function showFieldErrors(errors: Record<string, string>) {
    setFields(errors);
    const first = ['email', 'password'].find((name) => errors[name]);
    if (first) form.current?.querySelector<HTMLInputElement>(`[name=${first}]`)?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    setFields({});

    const parsed = text.schema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
      showFieldErrors(errors);
      return;
    }

    setPending(true);
    try {
      const { data } = await authApi.post<unknown>(`/${mode}`, parsed.data);
      // The router sees the new session and opens the home page.
      signedIn(authResponseSchema.parse(data));
    } catch (error) {
      const { error: message, fields: serverFields } = toErrorResponse(error);
      if (serverFields && Object.keys(serverFields).length > 0) showFieldErrors(serverFields);
      else setProblem(message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(24rem,2fr)_3fr]">
      <main className="px-5 py-7 sm:px-12">
        <Link to="/" className="inline-block rounded-sm">
          <Logo />
        </Link>
        <div className="mt-16 max-w-sm sm:mt-24">
          <h1 className="text-3xl font-semibold tracking-tight">{text.title}</h1>

          <form
            ref={form}
            noValidate
            onSubmit={(event) => void submit(event)}
            className="mt-7 space-y-5"
          >
            <Field
              name="email"
              label="Email"
              type="email"
              autoComplete="username"
              error={fields.email}
            />
            <Field
              name="password"
              label="Password"
              type="password"
              autoComplete={text.autoComplete}
              error={fields.password}
              hint={mode === 'register' ? `At least ${PASSWORD_MIN_LENGTH} characters` : undefined}
            />
            {problem && (
              <p role="alert" className="text-sm text-danger">
                {problem}
              </p>
            )}
            <Button type="submit" look="primary" disabled={pending} className="min-h-11 w-full">
              {pending ? text.pending : text.submit}
            </Button>
          </form>

          {(isRegistrationOpen || mode === 'register') && (
            <p className="mt-6 text-soft">
              {text.other.text}{' '}
              <Link to={text.other.to} className="font-medium text-ink underline">
                {text.other.link}
              </Link>
            </p>
          )}
        </div>
      </main>
      {/* The strip of an invented visit, only to look at. */}
      <div
        aria-hidden="true"
        className="hidden flex-col justify-end border-l border-line bg-side lg:flex"
      >
        <StripChart {...exampleVisit} className="h-[38vh] text-ink" />
      </div>
    </div>
  );
}
