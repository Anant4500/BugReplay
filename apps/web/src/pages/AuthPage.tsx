import {
  authResponseSchema,
  loginSchema,
  PASSWORD_MIN_LENGTH,
  registerSchema,
} from '@bugreplay/shared';
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { authApi, toErrorResponse } from '../lib/api.ts';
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

interface FieldProps {
  name: 'email' | 'password';
  label: string;
  type: string;
  autoComplete: string;
  error: string | undefined;
  hint?: string | undefined;
}

function Field({ name, label, type, autoComplete, error, hint }: FieldProps) {
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={name} className="block text-sm font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        aria-invalid={Boolean(error)}
        aria-describedby={note ? `${name}-note` : undefined}
        className="mt-1 block w-full rounded-md border border-slate-400 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700 aria-invalid:border-red-700"
      />
      {note && (
        <p
          id={`${name}-note`}
          className={`mt-1 text-sm ${error ? 'text-red-700' : 'text-slate-600'}`}
        >
          {note}
        </p>
      )}
    </div>
  );
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const text = content[mode];
  const form = useRef<HTMLFormElement>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function showFieldErrors(errors: Record<string, string>) {
    setFields(errors);
    const first = ['email', 'password'].find((name) => errors[name]);
    if (first) form.current?.querySelector<HTMLInputElement>(`#${first}`)?.focus();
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
    <main className="mx-auto min-h-screen max-w-sm px-6 py-16 text-slate-900">
      <p className="text-sm font-medium text-slate-600">BugReplay</p>
      <h1 className="mt-1 text-2xl font-semibold">{text.title}</h1>

      <form
        ref={form}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="mt-8 space-y-5"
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
          <p role="alert" className="text-sm text-red-700">
            {problem}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60"
        >
          {pending ? text.pending : text.submit}
        </button>
      </form>

      <p className="mt-6 text-sm text-slate-600">
        {text.other.text}{' '}
        <Link to={text.other.to} className="font-medium text-blue-700 underline">
          {text.other.link}
        </Link>
      </p>
    </main>
  );
}
