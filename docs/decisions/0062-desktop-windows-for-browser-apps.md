# D62: A browser app has a desktop version that works without a connection

Status: accepted. Builds on [D51](0051-desktop-downloads.md), [D52](0052-versions-and-in-app-updates.md), [D56](0056-openware-app.md) and [D61](0061-openware-app-sign-in.md).

## Context

A browser app ran only in a browser tab. The owner wants each one to have a desktop version too: a download that opens the app in a window of its own, the way an Electron app wraps a web app.

The first design, of 2026-11-28, showed the app from the website inside the window. The owner dropped it the next day: a download that needs the website has nothing over the browser. The choices that stand are the owner's:

- **The desktop version is a local copy.** It runs without a connection. A person either uses the app in a browser, or downloads it and uses it offline.
- **The web engine is the system's**, not a bundled Chromium: Edge WebView2 on Windows and WebKitGTK on Linux. Microsoft and the Linux distribution ship the engine's security fixes, and the download stays small.
- **Each app has its own download**, on its page of the website and in the Openware app, signed and updated as a desktop app is.
- **The window shows the app alone.** The owner asked on 2026-11-30 for Openware's bar to go from the desktop version: it took room and did little. Of three ways to keep what it held, the owner chose that those things show when needed: sign-in when an app uses cloud files, the account and **Sign out** in the cloud's dialog, a newer version as a notice, and the system's language. Switching the language by hand and a **Check for Updates** button of its own are gone from the window.
- **Accounts work when there is a connection.** Signing in and cloud files are as on the website. Without a connection those commands say they need one, and everything else works.

## Options considered

- **The Openware app puts the window program and the app's files together on the computer.** No change to the release format, but nobody gets a desktop version without the Openware app, and the app's files are checked by HTTPS only, not by the owner's key.
- **One download for each browser app, in the app's own release entry.** The download is the window program with the app inside it. It needs a way for an entry to say "browser app that also has downloads", and packaging at every release of the app.

The second is the decision.

## Decision

- **One program, owner code.** The desktop window lives in `apps/window`: a Rust program built on `tao` and `wry`. It is platform code, as the Openware app is.
- **A download is the program with the app after it.** Packaging puts a bundle after the program in the same file: the built shell, the app's built files and the app's release fields. The program reads the bundle from its own file. Packaging compiles nothing, so it takes seconds for each app.
- **The release entry says so.** A tool entry with `downloads` and `"browser": true` is a browser app whose downloads are its desktop version. The app's page offers the downloads beside **Open**, the catalog lists the app with both its address and its downloads, and the Openware app installs it as it installs any desktop app.
- **The page is the website's page, served by the program.** The window's web engine asks the program for every file. The shell and the app are on two origins of the program's own, apart as the website's are, with the response headers the website sends. The shell, the sandboxed frame and the bridge are the browser's code, unchanged. Each app has a profile of its own, so what it stores stays apart from every other app's.
- **Nothing local needs the website.** The program answers the shell's request for the release list with this app alone. Files, scratch storage, dialogs and themes are the shell's own and work without a connection.
- **Accounts go through the program.** The shell's requests to `/api` reach the program, which passes them on to the website of the app's channel with the session it keeps, and gives the page the answer. Without a connection it answers that accounts are unavailable. The page never holds the session.
- **Sign-in happens in the person's browser.** A passkey and Google do not work inside an embedded engine, so the window signs in as the Openware app does ([D61](0061-openware-app-sign-in.md)): the browser is sent back to the program on the same computer with a single-use code, and the page trades the code and its secret for a session (`POST /api/auth/app/session`). The person sees which app asks, by name. A code approved for a window cannot be traded for the Openware app's session, and the reverse.
- **Only the shell's own page reaches the program.** The program gives the top page a token before its scripts run. A request for accounts or for the program itself must carry it, so an app's frame can make neither.
- **Updates as a desktop app has them.** The download is signed with the owner's key for the app's id and version. The window checks its channel's site, offers a newer version in the shell, installs it and starts again. The Openware app updates it too.
- **The version counts everything in the download.** An app's version rises when the app, the shell or the window program changes.
- **One file on Windows.** WebView2 is reached through a small library of Microsoft's that this kind of build cannot hold inside itself. The program carries the library's bytes, puts the file beside itself at start, and loads it with a few lines of its own when the engine is first used. The linker's way of loading a library late is not used: with newer linkers its table is read-only, and until 2026-12-24 every Windows download ended with a crash there.

## Consequences

- A release of a browser app is packaged before it has downloads. The sim does it for its browser projects. The browser app is published without waiting for its desktop version.
- A change to the shell or to the window program is a new version of every browser app's desktop version.
- Windows needs the WebView2 runtime, which Windows 11 has and nearly every Windows 10 computer has. Linux needs the package for WebKitGTK 4.1. The window says so when it is missing.
- On Linux the app is shown by WebKit, which the browser tests cover. On Windows it is shown by the engine of Edge.
- The window's session is a browser's session, kept by the program in a file only the user can read. It is not listed on the Account page, as a browser's is not. Changing the password ends it with the account's other sessions.
- A cloud file passes through the program's memory on its way to the page.
- The window's crates are vendored apart from the native tools', in `target/window-vendor`, so the harness image holds what it held. Building the Linux program needs the development files of WebKitGTK 4.1 on the build server.
- No test runs the Windows program. By hand it was run under Wine with Microsoft's engine up to an open window with the engine started, where Wine does not draw the page.

Not covered: file associations, an installer, an icon in the Windows file itself, macOS, and permissions for the camera and microphone inside the window.
