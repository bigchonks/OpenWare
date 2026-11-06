# D37: Recovery codes, no email

Status: accepted.

## Context

A user who loses every passkey needs a way back in. The usual answer is an email link, which means storing an address and running an email service.

## Decision

Users can register several passkeys. At sign-up each account gets 10 one-time recovery codes, shown once and stored only as hashes. A recovery code signs the user in once so they can add a new passkey. Accounts hold no email address.

## Consequences

Accounts store no personal contact data. A user who loses every passkey and every recovery code cannot recover the account.
