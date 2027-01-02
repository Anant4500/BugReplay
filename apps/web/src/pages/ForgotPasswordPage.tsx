import { forgotPasswordSchema } from '@bugreplay/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { AuthFrame } from '../components/AuthFrame.tsx';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { authApi } from '../lib/api.ts';

export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string>();

  return (
    <AuthFrame title="Forgot your password?">
      {sentTo ? (
        // The same for every email. Only its owner learns whether there is an account.
        <p role="status" className="mt-4 text-soft">
          If <strong className="font-semibold wrap-anywhere text-ink">{sentTo}</strong> has an
          account, an email with a link is on its way. The link works once, for one hour.
        </p>
      ) : (
        <>
          <p className="mt-3 mb-7 text-soft">
            Enter your email, and we send you a link to choose a new one.
          </p>
          <FieldsForm
            fields={[{ name: 'email', label: 'Email', type: 'email', autoComplete: 'username' }]}
            schema={forgotPasswordSchema}
            submitLabel="Send the link"
            pendingLabel="Sending…"
            onSave={async ({ email }) => {
              await authApi.post('/password/forgot', { email });
              setSentTo(email);
            }}
          />
        </>
      )}
      <p className="mt-6">
        <Link to="/login" className="font-medium text-ink underline">
          Back to login
        </Link>
      </p>
    </AuthFrame>
  );
}
