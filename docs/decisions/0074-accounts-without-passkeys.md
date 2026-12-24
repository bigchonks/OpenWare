# D74: Accounts without passkeys and recovery codes

Status: accepted. Replaces [D35](0035-passkey-accounts.md) where it chose passkeys, and [D37](0037-recovery-codes.md). Changes [D60](0060-email-password-google-sign-in.md) and [D41](0041-accounts-in-the-harness.md), whose tests signed in with a passkey.

## Context

Accounts began with passkeys alone. Google and email with a password came later, and are what people expect. Passkeys then cost a third way to sign in, a second way to sign up, a set of recovery codes to store, and a warning about losing them. The only passkey account on the hosted site was the owner's.

## Options considered

- **Keep all three.** Passkeys resist phishing, but few people choose one, and an account without an address needs recovery codes.
- **Keep passkeys as an extra on accounts with an address.** No recovery codes, but still a third way to explain and maintain.
- **Google and email with a password only.**

## Decision

- **Two ways to sign in:** Google, and an email address with a password. An account can have both.
- **Every account has a verified email address.** A lost password is reset by email, so there are no recovery codes.
- **The migration** gives an account that had only Google its Google address, deletes the accounts that had only a passkey, and drops the tables of passkeys, their challenges and recovery codes.
- **Tests sign up by email.** `signIn` from `@openware/e2e` reads the code from the mailbox of the local stack or the harness.

## Consequences

- The sign-in panel, the Account page and the accounts service have less to them, and the SimpleWebAuthn libraries are gone.
- A site with neither Google nor email set up cannot sign anybody in. The panel says so.
- Accounts store an email address for everybody.
- Passkeys could return later as an extra way in for an account that has an address.
