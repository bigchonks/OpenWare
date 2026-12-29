# D83: User files on Hippius, encrypted with a key Openware holds

Status: accepted. Replaces "user files in R2" in the architecture.

## Context

Cloud files and work sessions were in a Cloudflare R2 bucket, readable by anyone with access to it. The owner wants them on Hippius, a Bittensor subnet, as the project is one too. Hippius is storage run by many parties, so what goes there must not be readable. People also had no way to take their data along or to delete their account.

Measured from the dev server on 2026-12-29: 1 MB took about 0.45 s each way and 50 MB about 4 s, every file came back as it was saved, and an overwritten or deleted file was never seen again.

## Options considered

- **Encrypt with a key Openware holds.** A new password keeps the files, and signing in with Google needs nothing more. Whoever takes over the accounts service could read the files.
- **Encrypt in the browser with a key only the person holds.** Not even Openware could read a file. Losing the password and the recovery code would lose the files for good, and Google sign-in would need a second password.
- **Let the storage encrypt.** The key would be with the storage, so it would protect against nothing there.

## Decision

- **Files are sealed in the accounts Worker, with a key Openware holds**, and stored in an S3 bucket on Hippius. The format is in `services/accounts/src/file-cipher.ts`.
- **What the owner sets stays in R2**, in a bucket of its own, so the site works while the storage does not answer.
- **Accounts can be downloaded as one ZIP file and deleted**, from the Account page.
- **User files are not backed up.** Copies would double what is stored, which the free 1 GB for each account and a larger paid plan cannot carry. The accounts database is backed up daily, encrypted.

## Consequences

- Losing `FILES_KEY` loses every file, so it is kept in more than one place.
- A file that Hippius loses, or that is deleted by mistake, cannot be brought back.
- While Hippius does not answer, cloud files and saved work do not open. Signing in and the apps still work.
- Opening and saving take longer than with R2, more so far from Europe.
- The storage can change without touching the files: any S3 bucket will do.
