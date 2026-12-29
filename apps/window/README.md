# Desktop window

The program every browser app's desktop version is made from. A download of a browser app is this program with the app after it in the same file, and it runs without a connection. The decision is [D62](../../docs/decisions/0062-desktop-windows-for-browser-apps.md).

The owner writes this program. Packaging makes one download for each browser app and system from it, which people get on the app's page of the website or install with the [Openware app](../desktop/README.md).

## What it does

- **Shows one app, from its own file.** The window's web engine asks the program for every file: the shell and the app, as the website serves them. The engine is the system's: Edge WebView2 on Windows, WebKitGTK on Linux.
- **Works without a connection.** Opening and saving files, the app's stored data, dialogs and themes need nothing from the website.
- **Has the assistant when there is a connection,** from the tab at the window's edge or Ctrl+J. It works in the app the window shows.
- **Has accounts when there is a connection.** The program passes the shell's account requests on to the website. Without a connection, signing in and cloud files say they need one.
- **Looks like the app.** The window's title is the app's name and its icon is the app's, the picture the website's files hold for it.
- **Keeps to the app.** A link to the website, or to another site, opens in the person's browser. A page that leaves the app is brought back to it.
- **Signs in through the browser.** See [Signing in](#signing-in).
- **Updates itself.** It looks for a newer version of the app on its channel's site and installs it for the next start, or when the person says so. See [Updates and the channel](#updates-and-the-channel).
- **Saves downloads.** On Linux a dialog asks where a file goes. On Windows the engine saves it to the Downloads folder and shows it.
- **Prints.** What the app prints opens in the system's print dialog, as pictures of its pages ([platform.md](../../docs/platform.md#printing)).
- **Opens once.** A second start of an app that is open brings its window to the front, and gives it the files the second start was given.
- **Takes and sends files.** Started with files, it gives them to the app. A file the app saved can go on to another installed Openware app. See [Files between apps](#files-between-apps).
- **Remembers its size.**
- **Closes without losing what the page stored.** The window disappears at once, and the program ends a moment later, once the web engine has written what the page stored last.

## The app in the file

Packaging writes a bundle after the program ([Package](#package)). The program reads it from its own file:

| Part | Holds |
|---|---|
| The app | Its id, name, description, project, capabilities and version, as its release entry has them |
| The shell | The built website frame, `apps/shell/dist` |
| The app's files | The tool's built browser app |
| Headers | The response headers of the shell and of the app, as the site and tools Workers send them |

The layout is every file's bytes, then an index as JSON, then 24 bytes: the index's length and the length of files and index together, each as 8 bytes with the lowest first, and the text `OPENWARE`. A file is kept deflated when that is smaller. `services/platform/src/local/window-bundle.ts` writes the bundle and `src/bundle.rs` reads it.

The program without a bundle says that it holds no app.

## Command line

```
<app> [FILE...]                  opens the app, with the files
<app> version                    prints the app's version
<app> icon FILE                  writes the app's icon
<app> channel [stable|preview]   prints or sets the channel the app follows
<app> updates [automatic|ask]    prints or sets how the app installs its updates
```

`icon` writes an icon file for a name that ends in `.ico` and a PNG image otherwise. The Openware app uses it for the application menu entry, and `channel` to give an app it installs its own channel. The exit code is 0 when it worked, 1 when something went wrong and 2 when the arguments make no sense.

## The page and the program

The window's page is the program's own. It is served from two origins, apart as the website's are:

| | Windows | Linux |
|---|---|---|
| The shell | `https://openware.localhost` | `openware://localhost` |
| The app, in its sandboxed frame | `https://openwaretool.localhost` | `openwaretool://localhost` |

The origins stay the same from one version to the next, so what an app stored is still there after an update. Every answer carries the headers the website sends for that origin, so the content security policy and the frame's limits are the browser's.

On the shell's origin the program answers:

| Address | Answer |
|---|---|
| `/releases/current.json` | The release list the shell reads: this app alone, with its files on the app's origin |
| `/api/*` | The account service of the channel's website, asked by the program with the session it keeps. `503` with the code `UNAVAILABLE` when the website cannot be reached or the build knows none |
| `GET /window/state` | The app, its version, the channel, the channel's website and the state of updates |
| `POST /window/updates/check` | Looks for a newer version now, then the state |
| `POST /window/updates/install` | Starts installing the version that was found, or restarts into the one that is installed already, then the state |
| `POST /window/updates/automatic` | `{"on": false}` has the program ask before it installs an update, then the state |
| `POST /window/channel` | `{"channel": "preview"}` sets the channel, then the state |
| `GET /window/files` | The files that wait for the app: each with an id, its name and its size |
| `GET /window/files/<id>` | That file's bytes, with its name in `X-File-Name`. It then waits no longer |
| `GET /window/handoff/targets?name=<file name>` | The installed Openware apps that open a file with that name: each with its id, name and project. `name` repeats for several files, and the apps are those that open them all |
| `POST /window/handoff/files?name=<file name>` | Takes a file's bytes as the body, writes the file on the computer and answers its id |
| `POST /window/handoff` | `{"target": "<app id>", "files": ["<id>", ...]}` starts that app with the files that were written, in that order |
| Any other address | The shell's file, or its page |

Besides that:

- **`window.openwareWindow`.** Before the page's scripts run, the program defines a frozen `{ app, version, token }` in the top page. The shell reads it and shows the app alone.
- **The token.** A request to `/api/` or `/window/` must carry the header `X-Openware-Window` with the token. The app's frame never gets the token, and its content security policy does not let it reach the shell's origin, so only the shell asks for accounts or for the program.
- **New windows.** The program never makes a second window. When the page asks for one, the address goes to the person's browser, if it is an `http` or `https` address. An app's frame cannot ask: its sandbox does not allow it.
- **Events.** The program tells the page that its state changed with the event `openware-window-state` on `window`, that files wait for the app with `openware-window-files`, and how a sign-in ended with `openware-window-sign-in`, whose `detail` is `{ code }` or `{ error }` with `cancelled`, `timeout` or `failed`.

## Signing in

On a computer where the person is signed in to the Openware app, this app uses that session (`src/shared.rs`) and needs no sign-in of its own. Signing out here signs out of Openware.

Google sign-in does not work inside an embedded web engine, so the person signs in with their own browser, as for the Openware app ([D61](../../docs/decisions/0061-openware-app-sign-in.md)).

1. The page makes a secret, keeps it and asks for a new window at `<website>/account/app` with its SHA-256, the challenge, and the app's id.
2. The program listens on this computer only (`127.0.0.1`, a port the system picks) and opens that page in the browser with the challenge, the port, a random state, the computer's name and the app's id.
3. The person signs in there and agrees. The page names the app and the computer. The website sends the browser back to the program with a code that works once.
4. The program sends the browser on to a page that says to go back to the app, and gives the code to the page in the window.
5. The page trades the code and its secret for a session (`POST /api/auth/app/session`), through the program, which keeps the session cookie the website sets.

The program gives up after 5 minutes. A request that does not carry the sign-in's state is refused, so no other page or program on the computer can end the sign-in. The page never holds the session, and the program never holds the secret.

## Calls from the Openware app

The [Openware app](../desktop/README.md#the-assistant)'s assistant works in this window. A call reaches the program through `openware_native::single`, which only programs of the same user can use, and the page answers it (`src/calls.rs`, `apps/shell/src/services/app-link.ts`):

1. The program tells its page of a call with the event `openware-window-calls`.
2. The page takes the next call with `GET /window/calls`. The header `X-Call` names it, and `204` means that none waits.
3. The page gives it to the app, as the assistant's calls on the website are given, and answers with `POST /window/calls/<id>`.

A call and an answer are one line of JSON, followed by the bytes of the files it names, in order.

## Files between apps

The desktop version takes part in Openware's files between apps ([D63](../../docs/decisions/0063-files-between-apps-on-the-computer.md), [platform.md](../../docs/platform.md#files-between-apps)).

- **Receiving.** The program is started with a file's path, by the person or by another app. A file given to a second start goes to the window that is open. The files wait in the program until the shell takes them (`/window/files`), and the shell offers each to the app as it does on the website: the app's next request to open a file returns it, and an app that listens for `files.offered` imports it at once.
- **Sending.** An app sends files itself with the bridge's `files.send`, such as the audio editor's **File > Send To**, and after an app saves a file the shell's **Saved** notice offers **Open in another app**. Either way the choices are the installed Openware apps that open the files, which the program lists from the records the Openware app keeps (`openware_native::handoff`). The program writes each file into the app's own folder, under `handoff`, and starts the chosen app once with all of them. Files sent more than a week ago are removed.

Only apps the Openware app installed are offered. `OPENWARE_APPS_HOME` names another folder of installed apps, and in a debug build `OPENWARE_HANDOFF_TEST` names a file that records what would be started, both for the tests.

## Updates and the channel

A download is signed with the owner's key for the app's id and version, as a desktop tool's is ([D52](../../docs/decisions/0052-versions-and-in-app-updates.md)). The program looks for a newer version a few seconds after it opens and every six hours, at `<website>/releases/apps/<id>.json`. It checks the signature, downloads the file, checks it and replaces its own file ([D82](../../docs/decisions/0082-automatic-updates.md)). The open window keeps the version it started with, About says that the new one is ready, and it runs from the next start on. With **Install updates automatically** turned off, the shell shows what was found, and the program installs it and starts again when the person says so. The choice is in the file `updates` with the app's data.

The channel decides the website: **Stable** follows production and **Preview** follows staging, for updates and for accounts. It is kept with the app's data. A session belongs to one channel's website.

## Where files go

| Files | Windows | Linux |
|---|---|---|
| Each app's stored data, session, channel, choice of updates, window size and the files it sent to other apps | `%LOCALAPPDATA%\openware-window\<id>\` | `~/.local/state/openware-window/<id>/` |

`OPENWARE_AGENT_HOME` names another folder, which the tests use. The session is in `session-<channel>.json`, which only the user can read. Removing an app in the Openware app leaves its stored data.

## What it needs

- **Windows:** the WebView2 runtime, which is part of Windows 11 and on nearly every Windows 10 computer. Without it the program says so and names where to get it.
- **Linux:** the system library WebKitGTK 4.1, version 2.40 or newer. Its package is `libwebkit2gtk-4.1-0` on Debian and Ubuntu and `webkit2gtk4.1` on Fedora. Without it the program cannot start, and the Openware app says so.
- **A blank window on Linux** comes from the graphics driver. Starting the program with `WEBKIT_DISABLE_DMABUF_RENDERER=1`, or with `WEBKIT_DISABLE_COMPOSITING_MODE=1` on a computer without a graphics card, shows the page.

## Source layout

| Path | Holds |
|---|---|
| `src/main.rs`, `src/cli.rs` | The entry point and the command line |
| `src/bundle.rs` | The app in the program's own file |
| `src/serve.rs` | What the program answers its window: the shell, the app and the release list |
| `src/forward.rs`, `src/session.rs`, `src/shared.rs` | Account requests passed on to the website, the session kept for it, and the Openware app's session |
| `src/calls.rs` | The calls of the Openware app's assistant, and the page's answers |
| `src/program.rs` | The program's state for the page: version, channel and updates |
| `src/handoff.rs` | The files that wait for the app, and a file sent to another installed app |
| `src/policy.rs` | Which addresses go to the person's browser, and which start a sign-in |
| `src/sign_in.rs` | The wait for the browser when the person signs in |
| `src/window.rs` | The window and the web engine in it |
| `src/tile.rs` | The app's icon from the bundle, in the sizes the window and the menu entry need |
| `src/place.rs` | The window's size from the last time |
| `openware_native::single` (`packages/native-sdk`) | One window for each app, which later starts give their files to |
| `src/loader.rs`, `src/loader.c`, `build.rs` | Windows only: the engine's loader library, carried in the program and loaded when it is first used |
| `locales/` | One catalog for each of Openware's languages ([languages](../../docs/languages.md)) |
| `services/platform/src/local/window-bundle.ts` (repository) | Writes the bundle |
| `scripts/window-runtime.sh`, `scripts/window-package.sh` (repository) | Build the program, and package an app in it |
| `tests/accounts/desktop-window.spec.ts` (repository) | A packaged app against the test platform, used through WebKit's driver |

## Build and test

The crate is its own Cargo workspace. Its crates are vendored into `target/window-vendor`, apart from the native tools', and it builds into `target/window`. The Linux build needs the development files of WebKitGTK 4.1 (`libwebkit2gtk-4.1-dev`), and the Windows build the `x86_64-pc-windows-gnu` Rust target and MinGW.

```sh
bash scripts/window-vendor.sh
cargo test --config apps/window/.cargo/config.toml --offline --manifest-path apps/window/Cargo.toml
cargo clippy --config apps/window/.cargo/config.toml --offline --manifest-path apps/window/Cargo.toml --all-targets -- -D warnings
cargo fmt --check --manifest-path apps/window/Cargo.toml
(cd apps/window && cargo deny --locked --config ../../deny.toml check)
```

The test of the whole program packages a test app in the debug build and opens it in a display of its own, without the platform and with it. It needs `WebKitWebDriver` (package `webkit2gtk-driver`), `xvfb-run`, `openbox` and `xdotool`, and is skipped without them:

```sh
cargo build --config apps/window/.cargo/config.toml --offline --manifest-path apps/window/Cargo.toml
pnpm exec playwright test tests/accounts/desktop-window.spec.ts --project chromium
```

A debug build takes its two websites from the file `OPENWARE_UPDATE_TEST` names, as every program built on [`openware-native`](../../packages/native-sdk/README.md#test-settings) does.

The lockfile changes outside the repository when a crate is added, since the repository's Cargo settings are offline: copy `apps/window` and `packages/native-sdk` to a folder with the same layout, run `cargo update` there and copy `Cargo.lock` back.

## Package

```sh
OPENWARE_UPDATE_STABLE=<production shell> OPENWARE_UPDATE_PREVIEW=<staging shell> OPENWARE_UPDATE_PUBLIC_KEY=<public key> \
  scripts/window-runtime.sh --out target/window/runtime
OPENWARE_APP_VERSION=<version> OPENWARE_WINDOW_RUNTIME=target/window/runtime \
  scripts/window-package.sh <tool>
```

The first command compiles the program for Windows and Linux, with the two websites and the public half of the release service's key in it. The second needs the tool's built app in `tools/<tool>/dist` and the built shell in `apps/shell/dist`. It puts the bundle after the program and writes the downloads into `tools/<tool>/dist`, unsigned, with `downloads.json` and `version.txt`, as packaging a native tool does. It compiles nothing. The release service then signs them ([platform.md](../../docs/platform.md#signing)).

The sim and the releaser do both for their browser projects, in the packaging sandbox ([devsim](../../docs/devsim.md)). The Openware app installs only what the key it was packaged with signed, so each website's apps are signed by that website's release service.

The Windows download is one file. Building refuses a Windows program that would need the engine's loader library beside it when it starts.
