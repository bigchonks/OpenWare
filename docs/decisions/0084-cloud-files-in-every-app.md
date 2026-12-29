# D84: Every app opens from the cloud and saves to it

Status: accepted.

## Context

Accounts had cloud storage, but only an app that called `cloud.open` and `cloud.save` could use it, and of the real apps only the audio editor did. The Files page listed documents and files together without folders, and had no way to add a file. A demo app that only noted a file's name looked as if it had saved the file.

## Options considered

- **Each app adds cloud commands.** Every app looks different, and each needs new spec points and work by miners.
- **The shell asks where a file comes from or goes to.** An app's own open and save commands reach the cloud at once, in the same way everywhere.
- **An app sees only the files it was given.** A bad app could read less, but a picture could not be used in two apps without choosing it again in each. The owner wants every app to be able to use every file.

## Decision

- **The shell asks**, for `files.open` and `files.save` of a signed-in person. Signed out nothing is asked, as before.
- **Every app may use every cloud file** of the person, through the dialog or, with the capability, through `cloud.*`.
- **Files are in folders**, and the Files page keeps them apart from the documents people work on in the apps.

## Consequences

- One more step for a signed-in person who opens or saves a file on the device. The save dialog starts on the place chosen last.
- A test that opens files while signed in uses `openFromDevice` of `@openware/e2e`.
- `cloud.open` and `cloud.save` stay, for an app that keeps a file's id in its state.
