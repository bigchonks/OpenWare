# D63: A file goes from one installed app to another

Status: accepted. Builds on [D51](0051-desktop-downloads.md), [D56](0056-openware-app.md) and [D62](0062-desktop-windows-for-browser-apps.md).

## Context

On the website a file moves from one browser app to another: after an app saves a file, the shell offers **Open in another app**, and the chosen app gets the file on its next request to open one. Nothing like it existed on the computer. The owner tested it with Openware's two audio apps, the browser audio editor and the native one, and a file could go neither way:

- the browser audio editor imported through a file chooser of its own, so the shell could give it nothing;
- a native tool is outside the shell, and nothing handed a file to or from a desktop program;
- in the desktop version of a browser app the offer was switched off.

The owner's choices, made on 2026-11-29:

- **The handoff works on the website between browser apps, and on the computer between installed apps.** An installed app is a native tool or the desktop version of a browser app. A browser tab does not reach a desktop program: it cannot start one.
- **The two audio apps get their side of it now**, written by the owner into the apps, and the specs say what was written.
- **A sent file lands in the window that is open, and sending is where the pointer is.** The owner found on 2026-11-30 that a send to the native audio editor opened a second window when one was open, and that the menu bar was the only way to send. An installed app has one window, which takes the files of a later start, and the audio editors send from a right-click on the audio and from a track's menu as well.
- **An app sends from its own menu, and more than the export.** The first version sent only through the notice after an export. The owner asked the same day for a direct **Send To** with three things to send: the selected audio, the selected tracks, and the whole project.

## Decision

- **An app says which files it opens.** `tool.yaml` has `opens`: file name extensions such as `.wav`. It travels with the release entry and the catalog. On the website an app that declares `files.open` and `opens` is offered only files with those extensions.
- **The Openware app leaves a record of each app it installs.** `app.json` in the app's folder holds its id, name, project, version and what it opens, from the catalog, and is brought up to date whenever the catalog is read. An installed app finds the others by these records, without the Openware app running.
- **Sending is the platform's code.** `openware_native::handoff` lists the installed apps that open a file, gives a place for the file in the sending app's own folder, and starts the chosen app with the file's path. A native tool calls it. For the desktop version of a browser app the program does the same on the shell's request, so the shell's **Open in another app** works there with the installed apps as its choices.
- **Receiving is being started with the file.** A native tool opens the files it is started with, as it always did. The desktop window takes them too, and gives them to the shell, which offers them to the app.
- **An installed app has one window.** A start while the app is open gives the open window its files and ends, and the window comes to the front (`openware_native::single`). The desktop window of a browser app and a native tool share that code. The native audio editor adds audio files to the open project as new tracks, and opens a project file as **File > Open** does.
- **An app hears that a file waits for it.** The bridge has the event `files.offered`. An app that listens imports the file at once, without the person pressing its own import command.
- **An app sends through the openware.** The bridge has `files.send`: a browser app hands Openware one or more files, and Openware asks the person which app takes them, among browser apps on the website and installed apps in a desktop window. The shell's notice after a save offers the same for the saved file.
- **Several files travel together.** Selected tracks go as one file for each track, and arrive as tracks: the receiving app is started once with all of them, and on the website one handoff holds them all.
- **Tool code stays small.** A browser tool asks Openware for files with `files.open`, listens for `files.offered`, and sends with `files.send`. A native tool sends over `openware_native::handoff`. Both audio editors have **File > Send To** with **Selected Audio**, **Selected Tracks** and **Entire Project**, the two selection items in the menu a right-click on a track's audio opens, and a send of one track in its **Track menu**. Everything else is owner code.

## Consequences

- Only apps the Openware app installed can receive a file. An app that was downloaded from the website and run from the Downloads folder can send, and is no target.
- A file that is sent is a copy in the sending app's folder, kept for a week.
- The bridge grows by one event, one capability and one method. Protocol version 1 stays: an app that uses none of them works as before.
- The owner wrote these changes inside the audio apps, where miners otherwise write all tool code. The specs carry both, with validation tests for the native command, so later miner work keeps them.

Not covered: a browser tab sending to a desktop program, file associations in the system's own **Open with**, and a native tool taking a file while its window is already open (a second window opens).
