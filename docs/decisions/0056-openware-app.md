# D56: The Openware app installs every desktop app

Status: accepted. [D75](0075-the-openware-app-is-a-launcher.md) later replaced its window with a launcher drawn by the shell. Builds on [D51](0051-desktop-downloads.md), [D52](0052-versions-and-in-app-updates.md) and [D53](0053-native-controls.md). [D82](0082-automatic-updates.md) makes updates automatic.

## Context

A desktop app was downloaded from its own page, one file at a time, and the user kept the file wherever the browser saved it. Nothing listed the apps a user had, nothing showed which had a newer version, and a second desktop app meant a second visit to the site. A suite of desktop software needs one program that installs, opens, updates and removes all of it.

## Decision

- **A desktop program, owner code.** The Openware app lives in `apps/desktop`, beside the shell. It is a Rust program built from the `openware-native` controls, in every language of the openware. It does what tools are forbidden to do: it downloads programs, replaces them and starts them. It is therefore platform code, not a project miners build.
- **It lists the whole release.** Desktop apps are installed, opened, updated and removed. Browser apps open in the browser. An app with no download for the computer links to its page.
- **Released as a desktop tool is.** The Openware app is the entry `openware` in a release's list of tools, with its downloads, version and signatures. Upload, staging, promotion, rollback, the update feed and the tool origin work unchanged. No tool may take the id: the registry refuses it. The shell and the catalog leave the entry out of their app lists and present it as the Openware app's download.
- **One catalog address.** Each shell origin answers `GET /releases/apps.json`: every app of its current release with its feed, without the Openware app. Installed copies read this address for as long as they exist, so its fields are only ever added to.
- **Only signed programs are installed.** The Openware app installs a download only after it has checked the owner's Ed25519 signature for that app, version and system, and the file's SHA-256, with the key compiled into it. The check is the one a tool's own update uses, in `openware_native::updates`. Whoever controls the site or the bucket cannot make it install another program.
- **Per-user folders.** Each app has a folder of its own in the user's apps folder, and an entry in the system's application menu. Nothing needs administrator rights. Removing an app removes its folder and its entry, and leaves the app's own settings.
- **Both update paths stay.** An app keeps its own Software Update ([D52](0052-versions-and-in-app-updates.md)). When an installed program has changed, the Openware app asks it for its version (`<app> version`, which every native tool answers), so the two agree.
- **Updates are the user's choice.** The Openware app checks when it opens, every 30 minutes while open and on request. It installs only when the user asks, for one app or for all. It runs only while its window is open.
- **A command line.** `list`, `install`, `update`, `uninstall`, `open` and `version` do the same without the window, with `--json` for scripts and agents.

## Consequences

A release format, the release service and the tools Worker are unchanged. The id `openware` and the address `/releases/apps.json` are permanent: installed copies depend on both.

The Openware app is packaged from the working tree by `scripts/openware-package.sh` and published with the working-tree publisher. The releaser and the development sim do not package it, as the releaser packages no desktop tool yet.

Not covered: an installer for the Openware app itself, starting at sign-in, updates without the user asking, a changeable apps folder, and macOS. Accounts in the Openware app were left out here and came with [D61](0061-openware-app-sign-in.md). Browser apps only opened in the browser here; since [D62](0062-desktop-windows-for-browser-apps.md) the Openware app also installs each one as a desktop app.
