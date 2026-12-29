# D82: Installed apps update by themselves

Status: accepted. Replaces "updates are the user's choice" in [D52](0052-versions-and-in-app-updates.md) and [D56](0056-openware-app.md) for the Openware app and the desktop versions of browser apps.

## Context

The Openware app and the installed apps found newer versions by themselves and then waited for a click. Most people never click, so they stay on old versions with their faults.

## Options considered

- **Install and restart at once.** Everybody is current, and somebody loses their place in the middle of work.
- **Install in the background, for the next start.** Nobody is disturbed. An app that stays open for weeks stays old for as long.
- **A service that runs all the time.** Updates also reach a computer where no app is open. It needs an installer, and uses the computer while nothing of ours is open.

## Decision

- **Newer versions are installed in the background, by default.** The running version is never ended.
- **The Openware app updates the installed apps that are closed**, after each answer of the platform and once an open one is closed. Its own new version runs from its next start on.
- **An app updates itself too**, so one that was downloaded without the Openware app stays current. Its new version runs from its next start on.
- **One switch.** **Install updates automatically** in the Openware app's Preferences, or in an app's About, turns it off. The Openware app passes the choice on to the apps it installs. Then updates wait for a click, as before.
- **The checks stay.** Only a download with the owner's signature for that app, version and system is installed. One that fails leaves the app as it was, says nothing and is tried again at the next look.

## Consequences

- A bad version reaches people without a click. Production gets only what stood on staging and passed its review, and a later version replaces it the same way.
- A native tool has its updates in its own code, which miners write. The Openware app keeps it current. Downloaded by itself, it still asks.
