# D75: The Openware app is a launcher with the assistant

Status: accepted. Changes [D56](0056-openware-app.md), whose window drew its own controls, and [D61](0061-openware-app-sign-in.md), whose session belonged to the Openware app only. Builds on [D62](0062-desktop-windows-for-browser-apps.md) and [D72](0072-an-assistant-that-works-in-the-apps.md).

## Context

The Openware app had an older look than the site and no assistant. A first version of this decision showed the whole site in the app's window, with the apps inside it. The owner rejected it: installed apps still opened as web pages, and the window was a website, not an app.

## Options considered

- **The site in a window.** One interface everywhere. Installing an app then has no visible effect, because the app opens as a page either way.
- **A native window with its own assistant.** It needs no web engine. The assistant and its conversation are built a second time in Rust.
- **A launcher drawn by the shell.** Screens of its own, with the site's colours and the site's assistant. Apps are programs on the computer and nothing else. It needs the system's web engine, as every browser app's desktop version does.

## Decision

- **Two screens beside a rail of icon buttons: Home and Apps.** Home has the installed apps as icons, which start the installed program in its own window, and the assistant. Apps has every app as a card, with a description, tags that filter the cards, a search, and **Install**, **Update** or **Open**. The first version had one screen with icons and a list; the owner asked for a catalog like the Apps screen of Adobe Creative Cloud. The Openware app never opens the web version of an app, in its window or in a browser.
- **The assistant works in the apps' own windows.** Openware passes each request to the app's window through the channel that programs on one computer already share (`openware_native::single`). A native tool is asked through its `mcp` command. The assistant asks the person before it installs an app, before it works in a native tool for the first time, and before it changes work that it did not make.
- **One sign-in for the computer.** The person signs in to the Openware app, through the browser as before. The installed browser apps use that session. Signing out in one of them signs out of Openware.
- **The interface is a page of the shell**, served by the program from its own file. The checks, folders and command line of D56 stay as they are.

## Consequences

- An app that is not installed cannot be tried from the Openware app. The website still offers its web version.
- Each installed app has one window with one document, so the assistant works on one document for each app at a time.
- An app's window needs a version with this channel. The assistant says so when an older one does not answer.
- On Windows the app needs the WebView2 runtime, which Windows 11 has. On Linux it needs WebKitGTK 4.1, on the command line too.
- The window's texts are the shell's, in English. The command line keeps Openware's languages.
