# D61: The Openware app signs in through the browser

Status: accepted. [D75](0075-the-openware-app-is-a-launcher.md) later let the session do what a browser's does, and let the installed browser apps use it. Changes [D56](0056-openware-app.md), which left accounts out of the Openware app. Builds on [D35](0035-passkey-accounts.md) and [D60](0060-email-password-google-sign-in.md).

## Context

Accounts existed only on the website. The Openware app is Openware's hub on a desktop, and the owner wants users to sign in to it with the same account.

A passkey belongs to the browser and the site, and Google refuses sign-in from a window embedded in a program. A desktop program therefore cannot show the sign-in form itself: the sign-in has to happen in the user's browser and be handed back to the program.

## Options considered

- **A sign-in form in the Openware app.** Only passwords would work in it: no passkeys and no Google. The program would see the password.
- **A code the user types.** The app shows a code and the user enters it on the website, as television apps do. It needs no connection between browser and app, so a link sent to somebody else can sign in the sender's app with that person's account.
- **The browser hands the sign-in back to the app on the same computer.** The app listens on an address of this computer only, the browser signs in and is sent there with a single-use code, and the app proves it began the sign-in. This is what `gcloud`, the GitHub desktop tools and editors do (RFC 8252 with PKCE). A link sent to somebody else ends at their own computer, where nothing listens.

## Decision

- **Sign-in is optional.** The Openware app works signed out as before: installing, opening and updating apps needs no account and works without a connection.
- **It covers the Openware app only.** Installed apps are written by miners and never hold an account's session.
- **The flow.** The app makes a random verifier, listens on `127.0.0.1` on a port the system picks, and opens the shell's page `/account/app` with the verifier's SHA-256 (the challenge), the port, a random state and the computer's name. The user signs in there if needed and approves. The shell asks the accounts Worker for a code and sends the browser to the app's address with it. The app exchanges the code and the verifier for a session of its own. A code works once, for two minutes, and only with the verifier of its challenge.
- **An app's session is a kind of its own.** It is a bearer token that reads the account (`GET /api/app/account`) and signs itself out, and nothing else: it is not accepted as a browser's cookie, and a browser's session is not accepted from the app. It lasts 30 days and renews with use, as a browser's does.
- **The user sees and ends them.** The Account page lists the computers where the Openware app is signed in and signs each out. Changing or resetting the password ends them with the account's other sessions. An account keeps the 20 newest.
- **The token is a file.** The app keeps it in its state folder, readable by its user only.

## Consequences

- The accounts database gets the migration `0004_app_sign_in.sql`: sessions have a kind, a device name and an id, and approved sign-ins wait in `app_sign_ins`.
- The two requests the app sends itself carry no `Origin`, which every other request that changes something must. They read no cookie, so a page on another site gains nothing by sending them.
- A program on the same computer that the user runs can read the token file, as it can read a browser's cookies. The token does little: it cannot read files, change the account or sign in a browser.
- Signing in needs a browser on the same computer as the Openware app.
- What a signed-in Openware app does beyond showing the account is not decided here. Cloud files on the desktop and signed-in desktop apps would need tokens limited to each app.
