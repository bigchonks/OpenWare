# D60: Email, password and Google sign-in beside passkeys

Status: accepted. [D74](0074-accounts-without-passkeys.md) later removed passkeys and recovery codes. Changes [D35](0035-passkey-accounts.md), which made passkeys the only way to sign in, and [D37](0037-recovery-codes.md), under which accounts held no email address. Accounts stay in our own Worker, and passkeys and recovery codes stay as they are.

## Context

A passkey was the only way to create an account or sign in. Passkeys are safe and quick for the users who have one, but most people expect to sign in with Google or with an email address and a password, and a sign-in page without either reads as broken. A user whose browser or device has no passkey support could not create an account at all.

## Options considered

- **Passkeys only.** No password to steal and no address to store, but unfamiliar, and no way in for a browser without passkeys.
- **A hosted sign-in service** such as Clerk or Auth0. Every method at once, but a vendor holds the identities and charges for each user, which D35 turned down and which still holds.
- **Email codes without passwords.** Nothing to hash or leak, but every sign-in waits for an email.
- **Google, email with a password, and passkeys, in our own Worker.** The methods users expect, at the cost of owning password storage, an email sender and an OAuth client.

## Decision

The accounts Worker offers three ways to sign in to the same account, and an account can hold all of them:

- **Google.** OAuth 2.0 authorization code flow with PKCE, a state and a nonce, written against Google's endpoints with no library. The ID token's signature, issuer, audience, expiry and nonce are checked. A Google user whose verified address already belongs to an account joins that account.
- **Email address and password.** A new account exists once a 6-digit code sent to the address comes back, so every stored address is verified and no two accounts share one. Passwords are stored as scrypt hashes (N 32768, r 8, p 3) and checked against a breached-password list when one is configured. A forgotten password is reset with an emailed code.
- **Passkeys.** As before. A passkey account still needs no address.

Email goes out through Cloudflare Email Sending's REST API, because the platform already runs on Cloudflare and the domain's DNS is there. The API works from a deployed Worker and from the local runtime alike.

Each way is offered only when its credentials are set: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for Google, and `EMAIL_ACCOUNT_ID`, `EMAIL_API_TOKEN` and `EMAIL_FROM` for everything that sends email. `GET /api/me` says which are on, and the shell shows only those. Without any, the service behaves as under D35.

An account keeps at least one way to sign in: the last of its passkeys, password and Google connection cannot be removed.

## Consequences

- Accounts now store an email address, and password accounts a password hash. The address is personal data: it is used to sign in, to send codes and to tell the user about a changed password or address, and for nothing else.
- Answers do not tell whether an address has an account. Signing up with a taken address and resetting an unknown one both answer as usual and send the address an email that says what happened. A wrong password and an unknown address get the same answer, after the same work.
- An address gets at most 5 codes an hour, a code takes 5 guesses, and an account takes no password for 15 minutes after 5 wrong ones in a row.
- Password hashing costs about a quarter of a second of CPU and 32 MiB for each sign-in, more than the Workers Free plan allows a request.
- Sending to any address needs the Workers Paid plan. On the Free plan, Cloudflare delivers only to addresses verified in the account.
- Recovery codes remain for passkey accounts. An account with an address recovers by email.
