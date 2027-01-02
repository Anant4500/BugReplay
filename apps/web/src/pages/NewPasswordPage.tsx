import {
  authResponseSchema,
  PASSWORD_MIN_LENGTH,
  resetPasswordSchema,
  type PasswordReset,
} from '@bugreplay/shared';
import { useLocation, useNavigate } from 'react-router';
import { AuthFrame } from '../components/AuthFrame.tsx';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { authApi } from '../lib/api.ts';
import { signedIn } from '../lib/session.ts';

const formSchema = resetPasswordSchema.pick({ password: true });

/** Opened by a one-time link, from an email or from the person who runs the server. */
export function NewPasswordPage() {
  // Browsers never send the part after the "#" to a server, so no log contains the secret.
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();

  async function send({ password }: Pick<PasswordReset, 'password'>) {
    const { data } = await authApi.post<unknown>('/password/reset', { token, password });
    // Replaced, so the used link does not stay in the history.
    await navigate('/', { replace: true });
    signedIn(authResponseSchema.parse(data));
  }

  return (
    <AuthFrame title="Choose a password">
      <p className="mt-3 mb-7 text-soft">You will be logged out on all other devices.</p>
      <FieldsForm
        fields={[
          {
            name: 'password',
            label: 'New password',
            type: 'password',
            autoComplete: 'new-password',
            hint: `At least ${PASSWORD_MIN_LENGTH} characters`,
          },
        ]}
        schema={formSchema}
        submitLabel="Save and log in"
        pendingLabel="Saving…"
        onSave={send}
      />
    </AuthFrame>
  );
}
