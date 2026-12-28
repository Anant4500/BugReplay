# Security

## Login

| Threat                                       | Protection                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| The database is stolen                       | Passwords are bcrypt hashes. Refresh tokens are stored only as hashes                           |
| A script on the page looks for tokens        | The refresh cookie is `HttpOnly`. The access token is only in memory                            |
| A refresh token is stolen                    | Each works once. Reusing an old one ends that login                                             |
| An access token is stolen                    | It works for 15 minutes at most                                                                 |
| A changed or forged access token             | Signature, algorithm, issuer and audience are all checked                                       |
| Another website sends a request              | `SameSite=Strict` cookie, plus an exact `Origin` check on every auth `POST`                     |
| Guessing passwords                           | 10 failures per account and address, and 50 per address, in 15 minutes                          |
| Finding out who has an account by logging in | Same message and similar time for a wrong password and unknown email                            |
| Secrets in logs                              | Request bodies are never logged. Prisma's messages are hidden, because they repeat query values |

If Redis is down, login attempts are refused. Allowing them would remove the limit on guessing.

## Known limits

- After logout, a copied access token works until its 15 minutes end.
- Registration says when an email is taken, so it can reveal who has an account. Hiding this needs
  email verification, which is out of scope.
- A script that runs inside the dashboard could still act as the user while the page is open.
- Behind a proxy, Express must be told to trust it. Otherwise all users share one rate limit. This
  belongs to deployment (M12).
- Safari does not store `Secure` cookies from `http://localhost`, so use Chrome or Firefox in
  development.
- The secret in `.env.example` is public. Production needs its own long random value.
