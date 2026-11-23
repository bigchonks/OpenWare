# Suite app

The desktop program that lists every app of the suite. It installs, opens, updates and removes the desktop apps, and opens the browser apps in the browser. The decision is [D56](../../docs/decisions/0056-suite-app.md).

The owner writes this program. It is built from the `suite-native` crate ([`packages/native-sdk`](../../packages/native-sdk/README.md)): its controls, its texts, and the checks that decide whether a download is installed.

## What it does

| Action | Result |
|---|---|
| **Install** | Downloads the app for this computer, checks the owner's signature and the SHA-256, and puts the program in the apps folder. Adds the app to the application menu. |
| **Open** | Starts an installed app. A browser app opens in the browser. |
| **Update**, **Update All** | Replaces an installed app with the newer version the platform offers. |
| **Uninstall** | Removes the app's folder and its application menu entry. The app's own settings stay. |
| **Details** | The installed and the latest version, the download size and what each version added and fixed. |
| **Open App Page** | The app's page on the website. |
| **Update and Restart** | Installs the Suite app's own update and starts the new version. |

The sidebar has **All apps**, **Desktop apps**, **Browser apps**, **Installed** and **Updates**. **Preferences** holds the language, the theme, the channel (Stable follows production, Preview follows staging) and whether installed apps get an application menu entry.

The app asks the platform when it opens, every 30 minutes while it is open and on **File > Check for Updates**. It installs only on request and runs only while its window is open.

## Where files go

| Files | Windows | Linux |
|---|---|---|
| Installed apps, one folder each | `%LOCALAPPDATA%\suite\apps\<id>\` | `~/.local/share/suite/apps/<id>/` |
| Application menu entries | Start menu, folder **Suite** | `~/.local/share/applications/suite-<id>.desktop` |
| Preferences and the list of installed apps | `%LOCALAPPDATA%\suite\` | `~/.local/state/suite/` |

Nothing needs administrator rights. `SUITE_APPS_HOME`, `SUITE_MENU_HOME` and `SUITE_AGENT_HOME` name other folders, which the tests use.

## Command line

```
suite-desktop list
suite-desktop install APP...
suite-desktop update [APP...]
suite-desktop uninstall APP...
suite-desktop open APP
suite-desktop version
```

An `APP` is an app's id, as `list` shows it. `update` without an id updates every installed app. `--json` prints one JSON document, and `--channel stable|preview` follows that channel for the run. The exit code is 0 when everything was done, 1 when something was not and 2 when the arguments make no sense.

## Source layout

| Path | Holds |
|---|---|
| `src/main.rs` | The entry point: the command line when the arguments name a mode, the window otherwise |
| `src/cli.rs` | The command line |
| `src/model/` | Everything without a window: folders, preferences, the list of installed apps, the session that installs and removes, application menu entries. No interface code. |
| `src/app/` | The window, built from `suite_native::ui` |
| `locales/` | One catalog for each of the suite's languages ([languages](../../docs/languages.md)) |
| `tests/cli.rs` | The real program against a platform on this computer, with downloads signed by a test key |
| `tests/texts.rs` | Every text the source asks for is in `en.json`, and every language has the same texts |
| `tests/harness/suite-app.spec.ts` (repository root) | The window, used through the accessibility interface |

## Build and test

The crate is its own Cargo workspace and builds offline from `target/native-vendor`, like a native tool:

```sh
bash scripts/native-vendor.sh
cargo test --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
cargo clippy --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml --all-targets -- -D warnings
cargo fmt --check --manifest-path apps/desktop/Cargo.toml
(cd apps/desktop && cargo deny --locked --config ../../deny.toml check)
```

The window has a test of its own, which opens the debug build in a desktop session against a platform of the test's and uses it through the accessibility interface: it installs, searches, updates and removes an app.

```sh
cargo build --config apps/desktop/.cargo/config.toml --offline --manifest-path apps/desktop/Cargo.toml
SUITE_NATIVE_APP=$PWD/target/native/debug/suite-desktop SUITE_BROWSERS=native \
  SUITE_FILES=tests/harness/suite-app.spec.ts SUITE_REPORT=/tmp/suite-app.json \
  bash tests/harness/native-session.sh -- pnpm exec playwright test -c tests/harness/playwright.config.ts
```

`cargo run` opens the window. A build that was not packaged knows no platform, so it lists only installed apps. To try it against a platform, give a debug build the test settings of [`suite-native`](../../packages/native-sdk/README.md#test-settings) in the file `SUITE_UPDATE_TEST` names.

## Package and publish

```sh
scripts/suite-package.sh --environments <environments.json> --key <update-key.pem>
pnpm --filter @suite/releases publish:local --only suite
```

The first command writes `apps/desktop/dist`: one download per system, `downloads.json` and `version.txt`. The environments file gives the two update sites, and the key signs the downloads. Use the key the desktop tools are signed with: the Suite app installs only what that key signed.

The second command uploads that build and adds the entry `suite` to the staging release, keeping every other entry. It reaches production with the next promotion. See [platform.md](../../docs/platform.md#the-suite-app).

The version is `major.minor` from `Cargo.toml`, then the number of commits that changed the app's folder, the `suite-native` crate, the theme, the toolchain or the packaging scripts.
