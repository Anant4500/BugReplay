import {
  authResponseSchema,
  changePasswordSchema,
  PASSWORD_MIN_LENGTH,
  type PasswordChange,
} from '@bugreplay/shared';
import { useState } from 'react';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { Page, PageTitle } from '../components/Page.tsx';
import { api } from '../lib/api.ts';
import { signedIn, useSession } from '../lib/session.ts';

export function AccountPage() {
  const session = useSession();
  /** Counts the changes. A new key empties the form, so no password stays on the screen. */
  const [changes, setChanges] = useState(0);

  async function change(passwords: PasswordChange) {
    // With the cookie, because the answer contains a new one.
    const { data } = await api.post<unknown>('/api/auth/password', passwords, {
      withCredentials: true,
    });
    signedIn(authResponseSchema.parse(data));
    setChanges((count) => count + 1);
  }

  return (
    <Page narrow>
      <PageTitle>Account</PageTitle>
      {session.status === 'signed-in' && (
        <p className="mt-1 wrap-anywhere text-soft">{session.user.email}</p>
      )}
      <section aria-labelledby="password" className="mt-8 max-w-sm">
        <h2 id="password" className="text-lg font-semibold">
          Change password
        </h2>
        <p className="mt-1 mb-5 text-soft">You will be logged out on all other devices.</p>
        <FieldsForm
          key={changes}
          fields={[
            {
              name: 'currentPassword',
              label: 'Current password',
              type: 'password',
              autoComplete: 'current-password',
            },
            {
              name: 'newPassword',
              label: 'New password',
              type: 'password',
              autoComplete: 'new-password',
              hint: `At least ${PASSWORD_MIN_LENGTH} characters`,
            },
          ]}
          schema={changePasswordSchema}
          submitLabel="Change password"
          pendingLabel="Changing…"
          onSave={change}
        />
        <p role="status" className="mt-4 text-good">
          {changes > 0 && 'Your password was changed.'}
        </p>
      </section>
    </Page>
  );
}
