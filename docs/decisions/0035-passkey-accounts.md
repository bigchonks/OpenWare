# D35: Passkey accounts in our own Worker

Status: accepted, except that [D74](0074-accounts-without-passkeys.md) removed passkeys. [D60](0060-email-password-google-sign-in.md) adds Google and email with a password beside passkeys.

## Context

Phase 7 replaces the test double behind `user.current` and `cloud.*` with real accounts. Sign-in can be built in our own Worker or bought from a hosted service such as Clerk or Auth0.

## Decision

Accounts run in our own Cloudflare Worker, `services/accounts`, using passkeys only, through the open-source SimpleWebAuthn library. The site Worker forwards `/api/*` on the app origin to it through a service binding, so the session is a first-party, HTTP-only cookie on the shell's origin. Tool origins never see it: tools reach accounts only through the bridge, as before.

## Consequences

No vendor holds user identities and there is no per-user fee. We own the security of sign-in, so its tests cover registration, sign-in, session expiry and recovery.
