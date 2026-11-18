# suite-native

The platform's crate for native tools. It gives a tool three things:

- **The suite's icons.** `suite_native::icons` holds the Lucide icons the browser tools show, as a font, with one constant for each icon. See [Icons](#icons).
- **Its version.** `suite_native::version()` returns the version the build was packaged as, such as `0.1.47`. Show it in the About dialog.
- **In-app updates.** `suite_native::updates::Updater` asks the platform for a newer version, verifies it, downloads it, replaces the running program and restarts it.

The owner writes this crate. A tool builds only the interface around it: the About dialog, the update dialog and the channel setting. A tool never downloads or replaces files itself.

## Use it

Every native tool depends on the crate by path. The owner adds the line to the tool's `Cargo.toml`:

```toml
suite-native = { path = "../../packages/native-sdk" }
```

Every call that reaches the network blocks until it is done. Call `check`, `install` and `restart` from a worker thread, never from the thread that draws the interface.

```rust
use suite_native::updates::{Channel, Check, Updater};

// About dialog.
let version = suite_native::version();

// Help > Check for Updates, on a worker thread.
let updater = Updater::new("audio-editor-native");
match updater.check(Channel::Stable) {
    Ok(Check::Current { version }) => { /* "Version {version} is the newest." */ }
    Ok(Check::Available(update)) => {
        // Show update.version and update.changes, then on "Update and restart":
        if update.installable() {
            updater.install(&update, &mut |progress| {
                // progress.received of progress.total bytes
            })?;
            updater.restart()?; // ends this process
        } else {
            updater.open_page(&update)?; // the app's page has the downloads
        }
    }
    Err(problem) => { /* show problem.to_string() */ }
}
```

## API

| Item | What it does |
|---|---|
| `version() -> &'static str` | The packaged version, or `0.0.0-dev` for a build that was not packaged. |
| `updates::Channel` | `Stable` follows production, `Preview` follows staging. `as_str()` gives `"stable"` or `"preview"`, and `"stable".parse::<Channel>()` reads one back, so a tool can keep the user's choice in its settings. The default is `Stable`. |
| `Updater::new(tool_id)` | An updater for the tool with this id, as in its `tool.yaml`. |
| `Updater::supported()` | Whether this build can update itself: it was packaged with an update site and the key that verifies updates. When it is false, say that updates are not available in this build. |
| `Updater::current_version()` | The same text as `version()`. |
| `Updater::check(channel)` | Asks the channel's site which version it offers. Gives `Check::Current { version }` when the running version is the newest or newer, or `Check::Available(update)`. |
| `Update` | `version`, `changes` (every version newer than the running one, newest first), `size` in bytes and `page`, the app's page on the platform. |
| `Change` | `version`, `date`, `added` and `fixed`: what one version changed, in the words of the product spec. |
| `Update::installable()` | Whether `install` can install it: it has a signed download for this system and the build has the key. Otherwise offer `open_page`. |
| `Updater::install(&update, &mut progress)` | Verifies, downloads and installs the update. `progress` receives a `Progress { received, total }` after each part of the download. |
| `Updater::restart()` | Starts the installed version with the arguments this one was started with and ends this process. It returns only when the new version could not be started. |
| `Updater::open_page(&update)` | Opens the app's page in the browser. |
| `UpdateError` | Why a check or an install did not finish. `to_string()` gives one sentence a dialog can show. |

`UpdateError` has these cases:

| Case | Meaning |
|---|---|
| `Unsupported` | The build has no update site for the channel, or no key. |
| `Network(detail)` | The site could not be reached or did not answer. |
| `Feed(detail)` | The site has no update information for the app, its answer could not be read, or it has no download for this system. |
| `Signature` | The download is not signed, or not by the owner's key. |
| `Checksum` | The downloaded file is not the one that was signed. |
| `Install(detail)` | The file could not be saved, unpacked or put in place, or the new version could not be started. |

## Icons

`suite_native::icons` is the Lucide icon set that browser tools take from `lucide-solid`, at the same version, so a native tool shows the same icons. The set is a font: `icons::FONT` is the TrueType file, and each icon is a constant holding its character, named after the icon in capitals, such as `icons::PLAY`, `icons::SKIP_FORWARD` and `icons::UNDO_2`. `icons::named("skip-forward")` finds one by its Lucide name, and `icons::ALL` lists every icon. The names are the ones on [lucide.dev/icons](https://lucide.dev/icons).

Give the font to egui once, when the app starts, as a fallback of the text font:

```rust
use eframe::egui::{FontData, FontDefinitions, FontFamily};
use std::sync::Arc;
use suite_native::icons;

let mut fonts = FontDefinitions::default();
fonts
    .font_data
    .insert(icons::FONT_NAME.to_owned(), Arc::new(FontData::from_static(icons::FONT)));
fonts
    .families
    .entry(FontFamily::Proportional)
    .or_default()
    .push(icons::FONT_NAME.to_owned());
creation.egui_ctx.set_fonts(fonts);
```

Then an icon is text: `RichText::new(icons::PLAY.to_string()).size(20.0)` in a button. [docs/styling.md](../../docs/styling.md#icons-in-a-native-tool) has the icon button pattern.

The font and the constants are generated: after the `lucide-solid` version in `pnpm-workspace.yaml` changes, the owner runs `scripts/native-icons.sh`. The font's licence is in `assets/LUCIDE-LICENSE`.

## What install does

1. It checks the Ed25519 signature of the download's entry before it downloads anything. The signature covers the tool's id, the version, the system and the file's SHA-256, so an older file cannot be offered as a newer version.
2. It downloads the file beside the running program, and stops when more bytes arrive than the signed size.
3. It checks the file's size and SHA-256.
4. When the file is a gzip archive, as the Linux download is, it unpacks the program from it. The file's first bytes say whether it is one, not its address, which the signature does not cover.
5. It refuses a file that is not a program for the system: an ELF file on Linux, an executable (`MZ`) on Windows. Other systems are not checked.
6. It makes the program executable and replaces the running program with it. On Windows the old program is moved aside first, since a running program cannot be overwritten.

When a step fails, the running program stays as it was and the downloaded files are removed. An install that ends with the app, because the user closed it, cannot remove its files: the next install removes them. They are beside the program, named after it with `.download-<number>` or `.update-<number>` added. An update is installed only when its version is greater than the running one, so a rollback on the platform never downgrades an installed app.

Restart after an install. On Linux the process cannot install a second update until it has, because the file it was started from is gone. `restart` works from any `Updater` of the process, also one made after the install.

Addresses must use HTTPS. Plain HTTP is accepted only for this computer (`localhost`, `*.localhost`, `127.0.0.1` and `[::1]`), which the local stack and tests use, and only when the update site itself is such an address: a feed read over HTTPS can name only HTTPS downloads and pages. A check waits at most 20 seconds, a connection 10 seconds, and a download stops when nothing arrives for 30 seconds.

## Where the settings come from

Packaging (`scripts/native-package.sh`) sets these when it compiles the tool. A build made without them reports version `0.0.0-dev` and `supported()` is false.

| Setting | Holds |
|---|---|
| `SUITE_APP_VERSION` | The version, such as `0.1.47`. |
| `SUITE_UPDATE_STABLE` | The production site, such as `https://suite.example`. |
| `SUITE_UPDATE_PREVIEW` | The staging site. |
| `SUITE_UPDATE_PUBLIC_KEY` | The Ed25519 public key that verifies updates: 32 bytes as 64 lowercase hexadecimal characters. |

The platform serves the feed at `<site>/releases/apps/<tool id>.json`:

```json
{
  "id": "audio-editor-native",
  "version": "0.1.47",
  "page": "https://suite.example/apps/audio-editor-native",
  "changes": [{ "version": "0.1.47", "date": "2026-11-14T18:35:20+00:00", "added": ["..."], "fixed": ["..."] }],
  "downloads": [{ "os": "windows", "arch": "x86_64", "url": "https://...", "size": 123, "sha256": "...", "signature": "..." }]
}
```

A signature is the Ed25519 signature, in hexadecimal, of this text, each line ending with a newline:

```
suite-update-v1
<tool id>
<version>
<os>
<arch>
<sha256>
```

## Test settings

Tests need a site and a key of their own, and must not replace the program under test. A debug build reads the JSON file that the `SUITE_UPDATE_TEST` environment variable names, once, when the version or an updater is first used. A release build ignores the variable, so a packaged app trusts only the site and key it was compiled with.

```json
{
  "version": "0.1.5",
  "stable": "http://127.0.0.1:4601",
  "preview": "http://127.0.0.1:4602",
  "public_key": "<64 hexadecimal characters>",
  "target": "/tmp/test/installed-app"
}
```

Every field is optional:

| Field | Effect |
|---|---|
| `version` | Replaces the running version, also for `version()`. |
| `stable`, `preview` | Replace the sites. An empty value removes the site. |
| `public_key` | Replaces the key. An empty value removes it. |
| `target` | `install` writes the verified program to this path instead of replacing the running one, `restart` returns without ending the process, and `open_page` opens no browser. |

## Build and test

The crate is its own Cargo workspace, like a native tool, and builds offline from `target/native-vendor`:

```sh
bash scripts/native-vendor.sh
cargo test --config packages/native-sdk/.cargo/config.toml --offline --manifest-path packages/native-sdk/Cargo.toml
cargo clippy --config packages/native-sdk/.cargo/config.toml --offline --manifest-path packages/native-sdk/Cargo.toml --all-targets -- -D warnings
cargo fmt --check --manifest-path packages/native-sdk/Cargo.toml
(cd packages/native-sdk && cargo deny --locked --config ../../deny.toml check)
```

The last command checks the crate's lockfile against the licences, advisories and sources in `deny.toml`, for Linux and Windows. It runs in the crate's folder so that Cargo reads the crate's own configuration. CI runs all five.

The tests run a site on this computer and sign with a fixed test key. The crate's pinned crates must also be in each native tool's `Cargo.lock`; after changing them, resolve both lockfiles and run `scripts/native-vendor.sh`.

## Reference session

`examples/headless.rs` is a headless session with only the version and update commands a native spec lists: `help.about`, `help.check-for-updates`, `updates.channel` and `updates.install`, with the `updates`, `disabled` and `problem` parts of the state. The owner's update tests pass against it, so it shows how a tool maps the crate onto its commands:

```sh
cargo build --config packages/native-sdk/.cargo/config.toml --offline --manifest-path packages/native-sdk/Cargo.toml --example headless
```

Run the tests against it as [docs/validation.md](../../docs/validation.md) says, with `SUITE_HEADLESS` set to `target/native/debug/examples/headless` and `SUITE_FILES` to the project's `updates.test.ts`.
