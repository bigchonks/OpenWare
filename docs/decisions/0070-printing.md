# D70: Apps print through Openware

Status: accepted. Builds on [D17](0017-tool-network-access.md) and [D62](0062-desktop-windows-for-browser-apps.md).

## Context

An app's frame has the sandbox `allow-scripts allow-downloads`, so a browser ignores its `window.print()`. Slides and Press were first specified without printing for this reason. The owner decided on 2026-12-22 that Press must print, as people expect of a word processor, and on 2026-12-23 that Slides must too.

The ways to allow it:

| Way | For | Against |
|---|---|---|
| `allow-modals` in every app's sandbox | One word | Every app could open the browser's own alert, confirm and prompt boxes at any time, and each app would have to make its page printable |
| The shell prints a PDF the app hands over | One permission an app declares, the same pages as its PDF export, no change to the sandbox | The shell has to print a PDF in each web engine |

## Decision

- **A capability, `files.print`.** `openware.files.print({ name, data })` takes a PDF. An app that prints already lays out pages for its PDF export, and its validation tests can read a PDF. Anything else is refused by its first bytes.
- **The browser's own PDF viewer prints where a page may use it:** Chrome, Edge and Firefox. The shell loads the PDF as a blob in a hidden frame and calls that frame's `print()`. Text stays sharp and long documents are quick. The shell's `frame-src` gains `blob:` for it.
- **Pictures of the pages print everywhere else:** in Safari, which keeps a page out of its viewer, in a browser without a viewer, and in the desktop windows. pdf.js draws each page at 300 dots per inch, and a print style sheet shows only those pictures, each on paper of its page's size. The code loads only when it is needed.
- **The way is found by trying,** not by the browser's name: when the viewer is missing or refuses, the pictures print.
- **The dialog is the browser's.** The printer, copies and printing on both sides are chosen there.
- **One document at a time.** A second call while one is being prepared fails with `UNAVAILABLE`. What was printed leaves the page with the next print or the app's session.

## Consequences

- An app never learns whether the person printed or cancelled: no browser says.
- A PDF can hold scripts and actions. pdf.js runs none of them. In Chromium's viewer, an action that opens an address or sends a form when the document opens reached no server in our test, and the shell's policy lets no frame leave for another site.
- Printed pictures are larger than text for the printer, and "Save as PDF" in such a dialog gives pages without selectable text. An app's own PDF export has text.
- The window for Windows uses the same code through WebView2. It was tested on Linux only.
