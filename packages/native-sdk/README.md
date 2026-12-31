# openware-native

The platform's crate for native tools. It gives a tool four things:

- **Openware's controls.** `openware_native::ui` holds the theme and every ordinary control: buttons, toolbars, menus, dialogs, forms and fields, tabs, notices. A tool builds its interface from them. See [Controls](#controls).
- **Openware's icons.** `openware_native::icons` holds the Lucide icons the browser tools show, as a font, with one constant for each icon. See [Icons](#icons).
- **Its version.** `openware_native::version()` returns the version the build was packaged as, such as `0.1.47`. Show it in the About dialog.
- **In-app updates.** `openware_native::updates::Updater` asks the platform for a newer version, verifies it, downloads it, replaces the running program and restarts it.

The owner writes this crate. A tool builds only the interface around it: the About dialog, the update dialog and the channel setting. A tool never downloads or replaces files itself.

## Use it

Every native tool depends on the crate by path. The owner adds the line to the tool's `Cargo.toml`:

```toml
openware-native = { path = "../../packages/native-sdk" }
```

Every call that reaches the network blocks until it is done. Call `check`, `install` and `restart` from a worker thread, never from the thread that draws the interface.

```rust
use openware_native::updates::{Channel, Check, Updater};

// About dialog.
let version = openware_native::version();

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

## Reaching the computer

A tool reaches files, sound, its settings and background work through this crate, never by itself. Each part has a desktop and a browser side, so the same tool runs in both ([D69](../../docs/decisions/0069-native-tools-in-the-browser.md)). `examples/services.rs` uses all of them.

| Part | Cargo feature | What it does |
|---|---|---|
| `app::run(window, make)` | `app` | Opens the tool's window, or takes the page's canvas, with Openware's look in place. |
| `files::open`, `files::save`, `files::folder` | `files` | Ask the person. Each takes an `Ask` and gives a `Picking`. `Ask::any` offers files of every kind too. `Picking::poll` gives the chosen paths once they answer, none when they chose nothing. |
| `files::read`, `files::read_text`, `files::write` | `files` | Read and write a file by its path. In a browser, writing to a path from `save` or `folder` gives the person the file. |
| `files::size`, `files::append` | `files` | How long a file is, and adding to the end of one. A page has nothing to add to, so `append` is for the desktop only. |
| `files::home`, `files::is_folder`, `files::create_folder`, `files::HAS_FOLDERS` | `files` | The person's home folder, and folders for several files. A browser has no folders: `HAS_FOLDERS` is false there, and a tool leaves out its folder settings. |
| `files::ask`, `files::picked`, `files::give_up` | `files` | Keep a dialog under a name and take its answer on a later frame, for code with nowhere to keep a `Picking`. |
| `app::CAN_CLOSE`, `app::TEXT_KEYS_COME` | `app` | Whether the tool can close its window, and whether the clipboard's keys come to it as text as well as keys. |
| `clock::now`, `clock::Instant` | | The time. `std::time` stops a page's program. |
| `store::Store` | | Small files kept between sessions, such as settings. |
| `audio::devices`, `audio::play`, `audio::playback_format`, `audio::record` | `audio` | List the devices, play to one, learn the format it will play in, record from one. A stream stops when it is dropped. In a browser the person is asked first (`audio::ASKS`): the recording hears nothing until `Recording::started`, and `Recording::problem` says why when it never does. What goes on beside it waits until then. |
| `task::start(step)` | | Long work. `step` does a few milliseconds of it at a time. Call `Task::poll` on every frame while it runs. |

Three rules keep a tool working in a browser:

- **Never wait.** A page that waits for an answer stops. Ask, keep the `Picking` or `Task`, and look at it on the next frame.
- **Ask for another frame** with `request_repaint` while something is under way.
- **Expect less.** A page records only when the tool's `tool.yaml` has `audio.record`, lists one playback device, and has no folders. `agent`, `handoff`, `single` and `updates` do not exist there: put their use behind `#[cfg(not(target_arch = "wasm32"))]`.

`scripts/native-web.sh <tool> --out DIR` builds a tool's browser page.

A crate written in C works in a browser too. The tool's `.cargo/config.toml` compiles it with clang and the headers of wasi-libc, and `native-web.sh` links wasi-libc with [`web/libc.c`](web/libc.c), which stands in for what would call a system: a crate can print nothing, open no file and read no variable there. `scripts/native-vendor-patch.sh` makes the one Rust crate compile that refuses a system without `errno`.

## API

| Item | What it does |
|---|---|
| `version() -> &'static str` | The packaged version, or `0.0.0-dev` for a build that was not packaged. |
| `updates::Channel` | `Stable` follows production, `Preview` follows staging. `as_str()` gives `"stable"` or `"preview"`, and `"stable".parse::<Channel>()` reads one back, so a tool can keep the user's choice in its settings. The default is `Stable`. |
| `Updater::new(tool_id)` | An updater for the tool with this id, as in its `tool.yaml`. |
| `Updater::with_version(tool_id, version)` | An updater for a program that runs a version it was not compiled with. The desktop window of a browser app uses it: its version is that of the app it carries. |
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

The Openware app ([`apps/desktop`](../../apps/desktop/README.md)) keeps other apps installed with the same checks:

| Item | What it does |
|---|---|
| `Updater::catalog(channel)` | Every app of the channel's release, from `<site>/releases/apps.json`, as `Listed` entries. The program that asks is left out. |
| `Updater::fetch_catalog(channel)`, `Updater::read_catalog(channel, body)` | The two halves of `catalog`: the document as the site sends it, and the apps it lists. A program that keeps the document between runs lists the apps before the site answers. |
| `Listed` | `id`, `name`, `description`, `project`, `version`, `changes`, `page`, `open` (where a browser app opens), `systems` and `size`. `desktop()` says it has downloads, `for_this_system()` that one is for this computer. |
| `Updater::managing(tool_id, target, installed)` | An updater for a copy of another app kept at `target`. `installed` is the copy's version, or `None` while there is no copy, when any version is offered. `install` writes the verified program to `target` and never touches the running program. |
| `Updater::offer(&listed)` | What `check` gives, for an app of the catalog, without a request of its own. |
| `Updater::open_listed_page(&listed)`, `Updater::open_in_browser(&listed)` | Opens the app's page, or a browser app, in the browser. |
| `Updater::shell(channel)` | The address of the channel's site, without a slash at its end, or `None` when the build knows none or may not talk to it. |
| `Updater::open_site_page(channel, path)` | Opens a page of the channel's site in the browser, such as `/account`. |

`UpdateError` has these cases:

| Case | Meaning |
|---|---|
| `Unsupported` | The build has no update site for the channel, or no key. |
| `Network(detail)` | The site could not be reached or did not answer. |
| `Feed(detail)` | The site has no update information for the app, its answer could not be read, or it has no download for this system. |
| `Signature` | The download is not signed, or not by the owner's key. |
| `Checksum` | The downloaded file is not the one that was signed. |
| `Install(detail)` | The file could not be saved, unpacked or put in place, or the new version could not be started. |

## Controls

`openware_native::ui` is Openware's look for a native tool, and its controls. Build a tool's menus, toolbars, dialogs and settings from these, never from egui's widgets directly and never from widgets of the tool's own: each control here already has Openware's colours and sizes in both themes, the role and name the acceptance tests and screen readers find it by, and the keys a person expects. `tests/harness/native-controls.spec.ts` proves each one with the code the owner's interface check uses on a tool.

Call `ui::install` once, when the app is created. It sets the colours, sizes and spacing of both themes from `packages/tool-sdk/styles/theme.json`, the tokens browser tools read, and registers the icons:

```rust
use openware_native::{icons, ui};

eframe::run_native("Audio editor", options, Box::new(|creation| {
    ui::install(&creation.egui_ctx);
    Ok(Box::new(Editor::new()))
}))
```

Every control takes the name its spec gives it and returns what the person did:

```rust
ui::menu_bar(ui, |ui| {
    ui::menu(ui, "File", |ui| {
        if ui::menu_item(ui, "Import", Some(&IMPORT_KEYS)).clicked() { /* run file.import */ }
        ui::submenu(ui, "Export", |ui| { /* more items */ });
    });
    ui::menu(ui, "View", |ui| {
        if ui::check_item(ui, "Snap to Grid", snap, None).clicked() { /* switch it */ }
    });
});

ui::toolbars(ui, |ui| {
    ui::toolbar(ui, "Transport", |ui| {
        if ui::icon_button(ui, icons::PLAY, "Play", Some(&SPACE)).clicked() { /* run transport.play */ }
        ui::toggle_icon_button(ui, icons::REPEAT, "Loop", looping, None);
    });
});

if exporting {
    let shown = ui::dialog(ui.ctx(), "Export Audio", |ui| {
        ui::form(ui, "Export Audio", |form| {
            if let Some(picked) = form.dropdown("File type", &FORMATS, format) { format = picked; }
            form.number(ui::Number::new("Sample rate", &mut rate, 8000.0..=192_000.0).unit("Hz"));
            form.checkbox("Trim blank space", &mut trim);
        });
        ui::dialog_buttons(ui, "Export", true)
    });
    if shown.dismissed || shown.inner.is_some() { exporting = false; }
    if shown.inner == Some(ui::Choice::Apply) { /* run the export */ }
}
```

| Control | Spec role | What it is |
|---|---|---|
| `install(context)` | | Openware's theme for the window, in both themes. Once, at creation. |
| `color(ui, token)`, `color_of(dark, token)`, `size(token)` | | A token's colour or length, for what the tool paints itself, such as a waveform. |
| `button`, `primary_button`, `danger_button` | button | A pill button as wide as its name. One primary button at most in a dialog or a panel. |
| `toggle_button(ui, name, on)` | button | Switches something on and off; reads as pressed while on. |
| `icon_button(ui, icon, name, shortcut)`, `toggle_icon_button` | button | A 32 pixel square with an icon. Its name is the action alone; its tooltip adds the shortcut. |
| `small_icon_button(ui, icon, name)`, `small_toggle_icon_button(ui, icon, name, on)` | button | A 24 pixel icon button for a crowded place, such as a track's panel or a clip's title bar, and its toggle, such as a track's Mute. A toolbar takes `icon_button`. |
| `toolbars(ui, add)`, `toolbar(ui, name, add)` | toolbar | The bar of toolbars. One that does not fit moves to the next row as a whole. |
| `menu_bar`, `menu(ui, name, add)` | button | The menu bar and a menu of it. `menu` alone is a button that opens a menu. |
| `icon_menu(ui, icon, name, add)` | button | A 24 pixel icon button that opens a menu, such as a track's or a clip's menu. |
| `submenu`, `menu_item(ui, name, shortcut)` | menuitem | An item that opens a further menu, and one that runs a command. |
| `check_item(ui, name, on, shortcut)`, `radio_item(ui, name, chosen)` | menuitemcheckbox, menuitemradio | An item that switches something, and one of a set of choices. The check finds both as the menuitem a spec lists. |
| `dialog(context, name, add)`, `dialog_buttons(ui, apply, enabled)` | dialog | A modal dialog with its name as heading, and its closing row: Cancel, then the main button. `dismissed` says Escape or a click outside closed it. |
| `message_dialog(context, name, text)` | dialog | Tells the person something, with OK. Carries the text as its description. |
| `window(context, name, open, add)` | dialog | A window that floats over the main window and stays open while the person works, such as a mixer or a history. Its close button, and Escape inside it, close it. |
| `form(ui, name, add)` with `Form::number`, `slider`, `text`, `dropdown`, `checkbox`, `row` | | Rows of a label and its control in two columns, as a dialog's settings are. |
| `Number::new(name, value, range).step(s).unit(u).show(ui)` | spinbutton | A number field. Up and Down step it, typing replaces it. |
| `Slider::new(name, value, range).step(s).show(ui)` | slider | Right and Up raise it, Left and Down lower it. `.vertical()` stands it upright, as a fader, and `.length(pixels)` sets how long it is. Show the value beside it yourself. |
| `text_field(ui, name, text)`, `TextField::new(name, text).width(w).hint(h).show(ui)` | textbox | One line of text; the second form where it needs a width or a hint of its own. |
| `dropdown(ui, name, options, chosen)` | combobox | Shows the chosen option; returns the index of the one picked. Closed, Up and Down choose; open, they move and Enter picks. |
| `checkbox(ui, name, on)`, `radio(ui, name, chosen)` | checkbox, radio | With the name beside it. |
| `list(ui, name, rows, chosen)` | listbox, option | Rows the person chooses one of, such as the steps of a history. Shows up to ten and scrolls past that. |
| `tabs(ui, name, names, chosen)`, `tab_panel(ui, name, add)` | tablist, tab, tabpanel | A row of tabs and the chosen tab's contents. |
| `group(ui, name, add)`, `region(ui, name, add)` | group, region | A named part of the window, such as a track or the workspace. |
| `status(ui, name, text)` | status | Text that reports what the tool is doing. Carries the text as its description. |
| `notice(ui, kind, name, text)` | status, alert | A coloured message: `Notice::Info`, `Success`, `Warning` or `Danger`. The last two are alerts. |
| `empty_state(ui, icon, title, hint)` | | What a part of the window shows while it is empty. |
| `progress(ui, name, done)` | | A thin bar for slow work; `None` while the amount is not known. |
| `table(ui, name, headers, add)` | | Striped rows under a row of headers. |
| `hint(ui, text)` | | A line of quieter text. |

A control goes where the layout puts it. To put one at a place the tool has worked out, such as a button on a clip's title bar, give it a `Ui` there: `ui.scope_builder(UiBuilder::new().max_rect(rect), |ui| ui::small_icon_button(ui, icons::X, "Delete track"))`. A control that cannot be used now goes inside `ui.add_enabled_ui(false, ..)`.

What a tool still draws itself is what only it has: the waveform, the timeline, the meters. Paint those in the tokens' colours, through `ui::color`, and give each the role and name its spec lists, as [docs/styling.md](../../docs/styling.md#native-tools) shows.

The controls' colours and shapes are tested against Openware stylesheet for browser tools (`src/ui/look.rs`): each expectation there is written by hand from `packages/tool-sdk/styles/openware.css`, so a button looks the same in a native tool and a browser tool, and a control whose look changes fails until the reference is changed on purpose too.

`examples/gallery.rs` is a window with every control, laid out as a tool lays out its own. Run it to see them:

```sh
cargo run --config packages/native-sdk/.cargo/config.toml --offline --manifest-path packages/native-sdk/Cargo.toml --example gallery
```

On Windows the text is in Segoe UI, the system's interface font, which Openware's `font-sans` token names; elsewhere it is in egui's own font.

## Text in the person's language

A tool keeps its text in `locales/`, one catalog for each of Openware's languages ([docs/languages.md](../../docs/languages.md)), and shows every word through this module:

```rust
// In main, and in the headless binary, before anything is shown.
openware_native::text::install("audio-editor", openware_native::catalogs!());

use openware_native::text::{t, t_with};
ui::button(ui, &t("edit.undo"));
ui::status(ui, &t("status.name"), &t_with("tracks.count", &[("count", &tracks.len())]));
```

| Item | What it does |
|---|---|
| `catalogs!()` | The catalogs of the crate that calls it, compiled in from its `locales` folder. A language with no file stops the build. |
| `text::install(tool, catalogs)` | Gives the program its texts and picks the language: the person's choice, kept in the tool's folder, or else their system's, or else English. |
| `text::t(key)`, `text::t_with(key, values)` | The text for a key of `locales/en.json` in the shown language, with `{places}` filled and a plural form picked by `count`. A key the language lacks gives the English text. |
| `text::set_language(code)` | Shows the program in that language from the next frame on and keeps the choice. A code Openware does not have is an `Err`. The tool's language command calls it. |
| `text::language()`, `text::shown()`, `text::languages()` | The shown language's code, its entry, and all of Openware's languages. |
| `ui::language_dropdown(ui, name)` | The control that chooses the language: each language by its own name. |

The words of Openware's own controls, such as a dialog's Cancel and OK, are the crate's and follow the language. So do the fonts: `ui::install` adds the system's fonts for the scripts egui's own font lacks.

## Command line and MCP server

`openware_native::agent` gives a tool its command line and its Model Context Protocol server, so a script or an AI agent uses it without its window ([docs/agents.md](../../docs/agents.md) lists the modes and the server's tools). A tool writes neither: it hands the module two things.

- **Its description**, the text of `product/agents/<project>.json`, which the owner writes from the spec.
- **Its answer to one request of the headless line protocol**: a line of JSON in, a line of JSON out, as its headless binary answers.

Call `agent::run` first thing in `main`, in the program and in the headless binary. It returns the exit code when the arguments name a mode, and `None` when they do not: the program then opens its window, with the files it was given.

```rust
const CATALOG: &str = include_str!("../../../product/agents/audio-editor-native.json");

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut session = start();
    let mut answer = |request: &str| respond(&mut session, request);
    if let Some(code) = openware_native::agent::run("audio-editor", CATALOG, &args, &mut answer) {
        return ExitCode::from(code);
    }
    // No mode: open the window.
}
```

The name is the one the command line shows in its help and the MCP server gives its clients. The session is the one the window would use, with the system's devices and the person's settings. `agent::wanted(&args)` says whether the arguments name a mode, for a tool that has to decide something before it makes its session.

### The open window

While the person allows it, an agent works in the window they have open instead of a session of its own: `<tool> mcp` connects to it, what the agent does shows there at once, and the agent can take a picture of the window. The module does the listening, the token and the log. A tool does two things.

- **Pump it in every frame.** Keep an `agent::Live` beside the session and call `pump` first thing in the frame, with the same answer the command line gets, on the window's own session:

```rust
// In the app's state: live: openware_native::agent::Live::new("audio-editor")
fn ui(&mut self, ui: &mut Ui, _frame: &mut eframe::Frame) {
    let session = &mut self.session;
    self.live.pump(ui.ctx(), &mut |request| respond(session, request));
    // The rest of the frame.
}
```

- **Give the person the switch.** A checkbox in the tool's preferences, off at first, that reads `agent::live::allowed(tool)` and sets `agent::live::allow(tool, on)`. The spec's command for it does the same, so `state()` and the checkbox agree. `pump` follows the switch within a second: it starts listening when it is switched on and stops when it is switched off.

Use the same tool name for `agent::run`, `Live::new` and the switch: it names the folder the three share.

In a browser page there is no command line and no other program to let in. The same `agent::Live` answers Openware's assistant there: make one beside the session and call `pump` in every frame, as in the installed window. A file the assistant gives is held as a path to read with `files::read`, and a file it saves goes to it and not to the person.

## Files between apps

A tool sends a file it made to another installed Openware app, which opens with it ([D63](../../docs/decisions/0063-files-between-apps-on-the-computer.md), [platform.md](../../docs/platform.md#files-between-apps)). The installed apps are those the Openware app installed: it leaves a record in each app's folder that says which files the app opens, from `opens` in the app's `tool.yaml`.

```rust
use openware_native::handoff;

let apps = handoff::targets("audio-editor-native", "mix.wav");
if let Some(app) = apps.first() {
    let file = handoff::file_for("audio-editor-native", "mix.wav")?;
    export_to(&file)?;
    handoff::send(app, &file)?;
}
```

| Item | What it does |
|---|---|
| `handoff::targets(own_id, file_name)` | The installed apps that open a file with that name, by its extension, in the order of their names. The app that asks is never among them. Each `Target` has the app's `id`, `name` and `project` |
| `handoff::targets_for(own_id, &file_names)` | The installed apps that open every one of several files, for files sent together |
| `handoff::target(own_id, id, file_name)` | The installed app `id`, when it opens the file |
| `handoff::file_for(own_id, file_name)` | A new place for the file in the tool's own folder, in a folder of its own, under a name that names nothing outside it. Files sent more than a week ago are removed |
| `handoff::files_for(own_id, &file_names)` | New places for several files that go together, in one folder. Two files of one name get a number, such as `drums 2.wav` |
| `handoff::send(&target, &file)` | Starts the app with the file. The file stays where it is |
| `handoff::send_all(&target, &files)` | Starts the app once with several files, in that order, such as one for each track |
| `handoff::apps_folder()` | Where the Openware app keeps the apps it installed. `OPENWARE_APPS_HOME` names another folder, for tests |
| `handoff::record(folder, &Record { .. })` | Writes an installed app's record, `app.json`. The Openware app calls it |

A tool receives a file as every program does: it is started with the file's path, and opens it. A tool with one window (next section) gets the file in the window that is open.

In a debug build, `OPENWARE_HANDOFF_TEST` names a file: a send then starts nothing and adds a line to that file, the app's id and each file's path with tabs between them. Validation tests use it.

## One window for each tool

A tool has one window. Started again while that window is open, the tool hands the open window the files it was given and ends, and the window comes to the front. A file another app sends therefore lands in the project the person has open, not in a second window.

```rust
use openware_native::single;

// In main, after the command line modes and before the window opens:
let files: Vec<PathBuf> = given_files(); // whole paths
let Some(window) = single::window("audio-editor-native", &files) else {
    return Ok(()); // The open window has the files.
};

// In every frame:
while let Some(files) = self.window.asked(ui.ctx()) {
    // Add the files to what is open. A start without files gives an empty list.
}
```

| Item | What it does |
|---|---|
| `single::window(tool, &files)` | Claims the tool for the window that is about to open. `None` when a window is open already: it was given the files and shown. A tool whose state folder cannot be written still gets a window, one that no later start reaches |
| `Window::asked(context)` | What a later start gave since the last call, and brings the window to the front. Call it in every frame until it gives `None` |
| `single::claim(folder, &files, started)` | The same for a program with an event loop of its own, such as the desktop window of a browser app: `started` runs on another thread for each later start |

Give whole paths: the open window reads the files itself, and a path that is not whole is left out. The claim lives in the tool's state folder, the one `agent::live::home(tool)` names, so a test that sets `OPENWARE_AGENT_HOME` has a window of its own. Only a program that can read that folder reaches the window: the first program leaves a token there, for its owner alone, and a later start says it.

## Icons

`openware_native::icons` is the Lucide icon set that browser tools take from `lucide-solid`, at the same version, so a native tool shows the same icons. Each icon is a constant holding its character, named as Lucide names it: `icons::PLAY`, `icons::SKIP_FORWARD`. `icons::named("skip-forward")` looks one up by Lucide's name.

`ui::install` registers the icon font, so a tool does nothing to load it. Give a constant to `ui::icon_button`, or show an icon in a place of the tool's own as text: `RichText::new(icons::PLAY.to_string()).size(20.0)`.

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
| `OPENWARE_APP_VERSION` | The version, such as `0.1.47`. |
| `OPENWARE_UPDATE_STABLE` | The production site, such as `https://openware.example`. |
| `OPENWARE_UPDATE_PREVIEW` | The staging site. |
| `OPENWARE_UPDATE_PUBLIC_KEY` | The Ed25519 public key that verifies updates: 32 bytes as 64 lowercase hexadecimal characters. |

The platform also serves every app's feed in one document at `<site>/releases/apps.json`, which `Updater::catalog` reads ([platform.md](../../docs/platform.md#the-openware-app)).

The platform serves the feed at `<site>/releases/apps/<tool id>.json`:

```json
{
  "id": "audio-editor-native",
  "version": "0.1.47",
  "page": "https://openware.example/apps/audio-editor-native",
  "changes": [{ "version": "0.1.47", "date": "2026-11-14T18:35:20+00:00", "added": ["..."], "fixed": ["..."] }],
  "downloads": [{ "os": "windows", "arch": "x86_64", "url": "https://...", "size": 123, "sha256": "...", "signature": "..." }]
}
```

A signature is the Ed25519 signature, in hexadecimal, of this text, each line ending with a newline:

```
openware-update-v1
<tool id>
<version>
<os>
<arch>
<sha256>
```

## Test settings

Tests need a site and a key of their own, and must not replace the program under test. A debug build reads the JSON file that the `OPENWARE_UPDATE_TEST` environment variable names, once, when the version or an updater is first used. A release build ignores the variable, so a packaged app trusts only the site and key it was compiled with.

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

The controls also have an acceptance test, which opens the gallery in a desktop session and uses each control through the accessibility bus, as the owner's interface check uses a tool's:

```sh
cargo build --config packages/native-sdk/.cargo/config.toml --offline --manifest-path packages/native-sdk/Cargo.toml --example gallery
OPENWARE_NATIVE_APP=$PWD/target/native/debug/examples/gallery OPENWARE_BROWSERS=native \
  OPENWARE_FILES=tests/harness/native-controls.spec.ts OPENWARE_REPORT=/tmp/native-controls.json \
  bash tests/harness/native-session.sh -- pnpm exec playwright test -c tests/harness/playwright.config.ts
```

The last of the five commands checks the crate's lockfile against the licences, advisories and sources in `deny.toml`, for Linux and Windows. It runs in the crate's folder so that Cargo reads the crate's own configuration. CI runs all five.

The tests run a site on this computer and sign with a fixed test key. The crate's pinned crates must also be in each native tool's `Cargo.lock`; after changing them, resolve both lockfiles and run `scripts/native-vendor.sh`.

## Reference session

`examples/headless.rs` is a headless session with only the version and update commands a native spec lists: `help.about`, `help.check-for-updates`, `updates.channel` and `updates.install`, with the `updates`, `disabled` and `problem` parts of the state. The owner's update tests pass against it, so it shows how a tool maps the crate onto its commands:

```sh
cargo build --config packages/native-sdk/.cargo/config.toml --offline --manifest-path packages/native-sdk/Cargo.toml --example headless
```

Run the tests against it as [docs/validation.md](../../docs/validation.md) says, with `OPENWARE_HEADLESS` set to `target/native/debug/examples/headless` and `OPENWARE_FILES` to the project's `updates.test.ts`.
