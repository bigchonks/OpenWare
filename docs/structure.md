# Code structure

Every tool has the same shape. Every rule on this page is a hard gate: a submission that breaks one scores zero. The rules live in [`structure.yaml`](../structure.yaml), and the checker reads them from there.

Run the checker before you submit:

```sh
pnpm structure check
```

Each error names the file, the rule and the fix.

## Layout

```
tools/<tool-id>/
  tool.yaml                   manifest: id, name, capabilities, the files it opens
  package.json, tsconfig.json, index.html, vite.config.ts
  src/
    main.tsx                  connects and mounts the frame, nothing else
    main.css
    headless.ts               createSession: the tool without its interface, for the validation tests
    app/                      the frame: layout, toolbars and menus, one component per file
    model/                    state the whole tool shares: the open document, the selection, undo
    features/<feature>/       one directory per spec feature (pdf.merge -> features/merge/)
      index.ts                the feature's public surface, re-exports only
      state.ts                the feature's own state
      ui/                     Solid components, one per file
      logic/                  pure functions, one per file
    shared/                   functions used by two or more features of this tool
      ui/                     components used by two or more features, or by the frame and a feature
  crates/<crate>/             optional Rust crates compiled to WebAssembly
    Cargo.toml
    src/lib.rs                re-exports only
    src/<module>.rs
    benches/
  tests/e2e/<feature>/        browser tests
  bench/                      benchmarks, written by the owner
    <name>.yaml               benchmark definition
    <name>.spec.ts            Playwright timing flow
    <name>.rs                 Rust benchmark program, measured in fuel
```

Submissions never change `bench/`.

A unit test sits next to the file it tests: `merge-pages.ts` and `merge-pages.test.ts`.

## Where code goes

There is one correct place for every piece of code.

| The code is | It goes in |
|---|---|
| Used by one feature | That feature's `logic/` (functions) or `ui/` (components) |
| Used by two or more features of one tool | The tool's `src/shared/` (functions) or `src/shared/ui/` (components) |
| A helper used only inside one file | That file, without `export` |
| State one feature owns, calls to the platform | The feature's `state.ts` or a component |
| State several features read or change, such as the open document, the selection or the undo history, and the operations on it, such as moving pages | The tool's `src/model/` |
| The layout that places the features' parts: the toolbar, menus, workspace and side panel | The tool's `src/app/` |

A tool is one piece of software, not a set of separate panels. The frame in `src/app/` lays out the whole tool, and each feature adds its parts to it: an action in the toolbar or a menu, behaviour in the workspace, a section in the side panel. Features that work on the same document read and change it through `src/model/`, so the user opens a file once and every feature acts on it. [docs/styling.md](styling.md) shows the frame's layout patterns.
| Heavy processing, where benchmarks justify it | A crate under `crates/`, called from `logic/` |

## Native tools

A project with `kind: native` in `product/projects.yaml` is a desktop tool: one Rust binary crate in `tools/<tool>/`, its own Cargo workspace, with its user interface in egui ([D49](decisions/0049-native-tools.md)). Its layout follows the same ideas as a browser tool's:

| File | Holds |
|---|---|
| `Cargo.toml`, `Cargo.lock`, `.cargo/config.toml` | The crates the tool may use, pinned, and where they and the build output live. Owner files. |
| `locales/<code>.json` | The tool's text, one catalog for each of Openware's languages ([languages.md](languages.md)); a browser tool keeps its own in the same place |
| `src/main.rs` | Starts the app and nothing else |
| `src/lib.rs` | The modules the app and the headless binary share |
| `src/bin/headless.rs` | The headless binary the validation tests drive ([validation.md](validation.md)) |
| `src/app/*.rs` | The frame: the menu bar, toolbars, workspace and side panel that place what features provide |
| `src/model/*.rs` | State several features share, such as the open project, and the operations on it |
| `src/features/mod.rs` | One `mod` line per feature |
| `src/features/<feature>/*.rs` | One feature's code |
| `src/shared/*.rs` | Code two or more features use |

Rust files are named in snake_case. The crate denies unsafe code, `unwrap`, `expect`, `panic` and printing to standard output, and clippy runs with warnings as errors. The tool builds offline from `target/native-vendor`, which `scripts/native-vendor.sh` fills from the lockfile, and builds into `target/native`, so run Cargo as the check does: `cargo build --config tools/<tool>/.cargo/config.toml --offline --locked --manifest-path tools/<tool>/Cargo.toml`. `--locked` keeps Cargo from rewriting the lockfile, an owner file the vendored crates follow. A native tool's own tests sit in `tools/<tool>/tests/e2e/<feature>/*.spec.ts`, written with `@openware/e2e/native`.

Every native tool depends on the `openware-native` crate in [`packages/native-sdk`](../packages/native-sdk/README.md), owner code as the tool SDK is for browser tools ([D52](decisions/0052-versions-and-in-app-updates.md)). Its command line and MCP server come from the crate too ([agents.md](agents.md)). Its interface is built from the crate's controls, `openware_native::ui` ([D53](decisions/0053-native-controls.md)). The version a tool shows is `openware_native::version()`, and it checks for, downloads and installs updates only through `openware_native::updates`. A tool has no version number, network request or binary replacement of its own. The checker refuses the names under `rust.forbidden_paths` in `structure.yaml`, `std::net`, the socket types such as `TcpStream` and the `ToSocketAddrs` host lookup, in every Rust file `[rust-forbidden-path]`. A tool starts no other program either: [`tools/clippy.toml`](../tools/clippy.toml), the Clippy settings of every tool's crates, bans `std::process::Command` and the socket types by what they resolve to, so a renamed import such as `use std::process::Command as Run;` fails the `rust-lint` step too. The owner's crates outside `tools/` keep the root `clippy.toml`, since the Openware app starts the apps it installs. No change may add a `clippy.toml` or `.clippy.toml` anywhere, so a tool cannot bring settings of its own.

A native tool keeps the same layers as a browser tool, which `rust.layers` in `structure.yaml` lists by role `[rust-layer]`. The model and the headless binary use no interface code (`egui`, `eframe`, `openware_native::ui`), so every command runs without a window. Neither the model nor `shared/` uses `crate::app` or `crate::features`. A feature never names another by `crate::features::<other>` `[cross-feature-import]`: what two features need goes into `shared/`, and state they share into `model/`.

```rust
// Bad: src/model/state.rs
use eframe::egui::Rect;
use crate::features::fades::Fade;

// Good: src/model/state.rs
use crate::model::fade::Fade;
```

A native tool reaches the computer only through `openware_native`, which has a desktop and a browser side for each part, so the same tool runs in both ([D69](decisions/0069-native-tools-in-the-browser.md)): files and their dialogs, sound, settings, the clock and background work. `rust.platform_only` in `structure.yaml` lists what it may not use itself, such as `std::fs`, `rfd` and `cpal` `[rust-platform-only]`. Its unit tests may.

```rust
// Bad
let audio = std::fs::read(path)?;

// Good
let audio = openware_native::files::read(path)?;
```

A feature folder is named in kebab-case and a Rust module in snake_case, so a module whose folder has a hyphen is declared with `#[path]`. The path is a plain string that stays in the folder of the file or below it, so the checker reads the file the compiler loads `[rust-module-path]`. That holds for every `path =` in the attribute, also inside `#[cfg_attr(...)]`:

```rust
// Bad
#[path = "../../target/extra.rs"]
mod extra;

// Good: src/lib.rs, inside `pub mod features { ... }`
#[path = "play-at-speed/mod.rs"]
pub mod play_at_speed;
```

A native tool is packaged for Windows and Linux ([D51](decisions/0051-desktop-downloads.md)), so its code compiles for both. A crate that `Cargo.toml` lists under `[target.'cfg(target_os = "linux")'.dependencies]`, such as `livi` for LV2 plug-ins, exists on Linux only: every use of it sits behind `#[cfg(target_os = "linux")]`, and the feature reports that it is unavailable elsewhere.

## Rules

The name in brackets is the rule id that appears in checker errors.

### Every file has a place `[unknown-file]`

Every file under `tools/` must match a role in `structure.yaml`. Any other file fails.

The checker skips build output and installed packages only where the build tools put them: `node_modules/`, `dist/` and `target/` directly in `tools/<tool-id>/`, and `pkg/` and `target/` directly in a crate. A folder with one of these names anywhere else is read like any other, so its files need a role. A symbolic link never has a role: a tool holds regular files only.

Bad: `tools/press/src/utils/helpers.ts`

Bad: `tools/press/src/features/merge/logic/dist/worker.ts`

Good: `tools/press/src/features/merge/logic/parse-range.ts`

### Names `[naming]` `[export-name]`

File and directory names are kebab-case. Rust modules are snake_case. A file is named after its export: `merge-pages.ts` exports `mergePages`, and `page-list.tsx` exports `PageList`.

```ts
// Bad: logic/mergePages.ts
export function merge() {}

// Good: logic/merge-pages.ts
export function mergePages() {}
```

### One export per file `[exports-one]`

A `logic/` or `shared/` file exports one function. A `ui/`, `shared/ui/` or `app/` file exports one component. A `model/` file may export several values, such as a store and the functions that change it. Types and interfaces may be exported next to it. Default exports are not allowed.

```ts
// Bad: logic/build-report.ts
export function buildReport() {}
export function formatLine() {}

// Good: logic/build-report.ts
function formatLine() {}
export function buildReport() {}
```

If `formatLine` is used by other files, move it to `logic/format-line.ts`.

### index.ts and lib.rs only re-export `[reexport-only]` `[rust-reexport-only]`

A feature's `index.ts` only contains `export ... from` lines. A crate's `lib.rs` only contains `mod x;`, `pub use` and inner attributes such as `#![forbid(unsafe_code)]`.

```ts
// Bad: features/merge/index.ts
export const MAX_FILES = 20;

// Good: features/merge/index.ts
export { MergePanel } from "./ui/merge-panel.tsx";
```

```rust
// Good: crates/pdf-core/src/lib.rs
#![forbid(unsafe_code)]

mod merge;

pub use merge::merge_pages;
```

### Logic is pure `[pure]`

`logic/` files take data in and return data. They never use the DOM, the network, storage, timers, randomness or the clock. The banned names are `impure_globals` and `impure_members` in `structure.yaml`, such as `window`, `document`, `fetch`, `localStorage`, `setTimeout`, `Date.now` and `Math.random`. A `declare` line does not make one of them local.

```ts
// Bad: logic/stamp-name.ts
export function stampName(name: string): string {
	return `${name}-${Date.now()}`;
}

// Good: logic/stamp-name.ts
export function stampName(name: string, now: number): string {
	return `${name}-${now}`;
}
```

Read the clock in `state.ts` or a component, and pass the value in.

### Imports follow the layers `[import-not-allowed]` `[import-unresolved]`

Each role may import only these:

| File | May import |
|---|---|
| `src/main.tsx` | app, feature `index.ts`, model, `main.css`, `headless.ts`, `text.ts`, `@openware/tool-sdk`, `solid-js` |
| `src/text.ts` | the catalogs in `locales/`, `@openware/tool-sdk`: it makes the tool's `t` ([languages.md](languages.md)), which every role but `logic/` and `shared/*.ts` may import |
| `app/*.tsx` | app components and styles, feature `index.ts`, model, shared components, shared, `headless.ts`, `@openware/tool-sdk`, `solid-js`, allowed packages |
| `src/headless.ts` | state, logic, model, shared, `@openware/tool-sdk`, `solid-js`, allowed packages: no interface code, as it runs in Node |
| feature `index.ts` | the feature's components, logic and state |
| `ui/*.tsx` | components, component styles, logic, state, model, shared components, shared, `@openware/tool-sdk`, `solid-js`, allowed packages |
| `state.ts` | logic, model, shared, `@openware/tool-sdk`, `solid-js`, allowed packages |
| `model/*.ts` | model, shared, crates, `@openware/tool-sdk`, `solid-js`, allowed packages |
| `logic/*.ts` | logic, shared, crates, allowed packages |
| `shared/*.ts` | shared, allowed packages |
| `shared/ui/*.tsx` | shared components and their styles, model, shared, `@openware/tool-sdk`, `solid-js`, allowed packages |
| `*.test.ts(x)` | app, components, logic, state, model, shared components, shared, `@openware/tool-sdk`, `@openware/tool-sdk/testing`, `solid-js`, `@solidjs/testing-library`, `vitest`, allowed packages |
| `tests/e2e/**` | `@playwright/test`, `@openware/e2e` |
| `bench/*.spec.ts` | `@playwright/test`, `@openware/e2e` |
| `vite.config.ts` | `@openware/tool-build` |

"Allowed packages" are the project's `allowed_packages` in `product/projects.yaml`. A package name also covers its subpaths, so `solid-js` covers `solid-js/web`. An `import type` of a platform package or an allowed package works in any file.

A crate is imported as `@crates/<crate>`, and only from `logic/`.

```ts
// Bad: ui/merge-panel.tsx
import { mergePages } from "@crates/pdf-core";

// Good: logic/merge-files.ts
import { mergePages } from "@crates/pdf-core";

export function mergeFiles(files: Uint8Array[]): Uint8Array {
	return mergePages(files);
}
```

### Features never import each other `[cross-feature-import]`

A feature imports only its own files, `model/` and `shared/`. When two features need the same function, move it to `shared/`; when they need the same state, keep it in `model/`. The model never imports a feature, so features stay independent of each other.

```ts
// Bad: features/split/logic/split-pages.ts
import { parseRange } from "../../merge/logic/parse-range.ts";

// Good: features/split/logic/split-pages.ts
import { parseRange } from "../../../shared/parse-range.ts";
```

### Stay inside your tool `[import-escapes-tool]`

Relative imports may not leave `tools/<tool-id>/`. Use packages for anything outside the tool. A file named by `new URL("...", import.meta.url)` counts as an import: this rule, the layer rules and the feature rule apply to it, whether the path is in quotes or backticks.

```ts
// Bad
import { connect } from "../../../../packages/tool-sdk/src/index.ts";

// Good
import { connect } from "@openware/tool-sdk";
```

### Shared code is shared `[shared-min-features]`

Every file in `shared/` and `shared/ui/` must be used by at least two features; the frame in `app/` counts as one. Tests do not count. If only one feature uses it, move it into that feature's `logic/` or `ui/`, together with its test.

### No reimplementation `[reimplementation]`

A function may not repeat another function of the same tool. The checker compares the body of every function with at least 40 tokens, after it replaces names and literals with placeholders. Two bodies match when they are equal, or when 90% of their five-token sequences are the same. Tests are not compared, and tools are never compared with each other.

The error names the function that already exists. Shared files count as existing first, then files in path order.

```
tools/press/src/features/split/logic/total-bytes.ts:3  [reimplementation]
  `totalBytes` repeats `sumSizes` in tools/press/src/features/merge/logic/sum-sizes.ts:3. Import `sumSizes` instead; if two features need it, keep it in src/shared/.
```

Here both features need the function, so move `sumSizes` to `src/shared/sum-sizes.ts`, import it in both features and delete `totalBytes`.

### Tests and styles sit next to their file `[requires-sibling]`

`page-list.test.tsx` needs `page-list.tsx` in the same folder. `page-list.css` needs `page-list.tsx`.

### Function limits `[params]` `[complexity]`

| Limit | Value |
|---|---|
| Parameters per function | 4 |
| Cognitive complexity per function | 15 |

When a function needs more than four values, pass one object with named fields. When a function grows too complex, return early and move branches into smaller functions.

Files and functions may be any length. What keeps a tool organised is the layout above: every file has one role and one place, a component or logic file exports one thing, and features do not import from each other. Write code a reader can follow, with the comments it needs; never shorten or squeeze code to make a file smaller.

### No switched-off checks `[forbidden-comment]` `[no-any]`

These comments are never allowed: `biome-ignore`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` and `eslint-disable`. The `any` type is not allowed, in tests too.

```ts
// Bad
export function parse(data: any) {}

// Good
export function parse(data: unknown) {}
```

Fix the code the check reports instead of switching the check off.

### Styles use the theme `[style-color-literal]` `[style-font]` `[style-unknown-token]` `[style-important]` `[style-theme]`

Colours, fonts and font sizes in stylesheets and `style` attributes come from the SDK's theme tokens, every `var(--openware-*)` names a real token, `!important` is not allowed, and `tool.yaml` declares `ui.theme`. [docs/styling.md](styling.md) explains each rule with examples, lists the token families and describes the recommended layout patterns.

### Safe Rust `[rust-forbid-unsafe]` `[rust-unsafe]` `[rust-forbidden-attribute]` `[rust-forbidden-macro]`

Every crate's `lib.rs` starts with `#![forbid(unsafe_code)]`. The `unsafe` keyword is not allowed. Attributes that switch lints off, `#[allow(...)]` and `#[expect(...)]`, are not allowed either, also inside `#[cfg_attr(...)]`. Clippy runs with warnings as errors and bans `unwrap` and `expect` outside tests.

Every attribute is written out in full, so the checker reads the attribute the compiler sees. Spaces or comments between `#` and `[` change nothing: `# [allow(...)]` is `#[allow(...)]`. A macro may not put an attribute together: a `$` variable inside an attribute's brackets, as in `#[$meta]` or `#[doc = $text]`, and a `#` that opens no attribute are not allowed. A raw identifier such as `r#type` is fine.

The macros under `rust.forbidden_macros` in `structure.yaml` are not allowed. `include!` is one: it pastes code from a file the checker does not read. Write the code in a module file and declare it with `mod`. Importing the macro under another name, as in `use std::include as paste;`, is not allowed either. `include_str!` is fine, for example to read the theme as [docs/styling.md](styling.md) shows.

```rust
// Bad
#[allow(clippy::cast_possible_truncation)]
pub fn low_byte(value: u32) -> u8 {
    value as u8
}

// Good
pub fn low_byte(value: u32) -> u8 {
    value.to_le_bytes()[0]
}
```

### Crates only export `[rust-js-import]`

A crate under `crates/` takes data in and returns data. It imports nothing from JavaScript: `extern` blocks, which wasm-bindgen fills with JavaScript functions or with code from an `inline_js` string, and wasm-bindgen's `link_to!`, under its own name or another, are not allowed.

```rust
// Bad
#[wasm_bindgen]
extern "C" {
    fn alert(text: &str);
}

// Good
#[wasm_bindgen]
pub fn page_count(data: &[u8]) -> u32 {
    count_pages(data)
}
```

Read what the crate needs in `logic/` or `state.ts` and pass it in as a parameter.

### No unused code

knip reports unused files and exports, and imports of packages that `package.json` does not list. Delete what nothing uses, or remove its `export`. Tool `package.json` files belong to the owner and list every allowed package up front, so a listed package that is not used is fine.

## Security rules

`pnpm structure check:security` scans every TypeScript file and every `index.html` under `tools/`. It parses the files and never runs them. Like the rules above, every finding is a hard gate. A local variable or property that only shares a name, such as a parameter called `fetch` or `options.window`, is fine. A `declare` line does not make a name local: `declare const fetch: ...` still names the global, and so does `fetch` in `{ fetch }`.

The scan reads names, so it is a best effort and not a sandbox: code that builds a name at runtime can still get past it. The tool's frame, its content security policy and the harness container are the barriers; the scan keeps honest code clear of them and makes the rest stand out.

### No code from strings `[security:eval]` `[security:function-constructor]` `[security:string-timer]` `[security:dynamic-import]`

`eval`, the `Function` constructor, reading `.constructor` from a value or naming it in any other way (the text `"constructor"` as a string, a template, a computed member or joined pieces of fixed text; a class's own `constructor()` is fine), strings given to `setTimeout` and `setInterval`, also through a variable or parameter that holds a string, `import()` and `import.meta.glob` are not allowed.

```ts
// Bad
setTimeout("refresh()", 100);
const { parsePdf } = await import("./parse-pdf.ts");

// Good
setTimeout(() => refresh(), 100);
import { parsePdf } from "./parse-pdf.ts";
```

### No network outside the bridge `[security:network]`

Tools have no network access. `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `navigator.sendBeacon`, `importScripts`, `RTCPeerConnection`, its prefixed forms `webkitRTCPeerConnection` and `mozRTCPeerConnection`, and `WebTransport` are not allowed, also through `window.`, `globalThis.`, `self.`, `frames.`, `top.`, `parent.` or `opener.`. Apart from `fetch`, these names are not allowed as a member of any object either, such as `event.view.WebSocket` or `options.sendBeacon`, because a window reached through an event has them too. Load and save data through the bridge: `openware.files.open`, `openware.files.save`, `openware.scratch` and `openware.cloud`. The browser holds a tool to this too: its content policy lets it load files from its own origin only, and `Connection-Allowlist` covers what no content policy does, peer connections. Only Chromium (from version 152) has that header, so in Firefox and Safari the scan, the winner check and the AI review are what stops one.

### No HTML or script injection `[security:html-injection]` `[security:script-element]` `[security:event-attribute]`

Do not assign `innerHTML`, `outerHTML` or `srcdoc`: in code, as a JSX attribute, as a property of an object literal such as `Object.assign(el, { innerHTML })`, or with `setAttribute("srcdoc", ...)`. Do not call `insertAdjacentHTML`, `document.write` or `createElement("script")`. Render with Solid JSX, or set `textContent` for plain text. `createElement` takes a literal tag name. `setAttribute` takes a literal attribute name that does not start with `on`; attach handlers in JSX, like `<button onClick={save}>`.

### No hidden global access `[security:global-access]`

Computed access such as `window[name]`, `globalThis[...]` or `self[...]`, `Reflect.get` on these objects, and using `window`, `globalThis`, `self`, `frames`, `top`, `parent` or `opener` as a value can reach any global. Node's `global` counts as the global object too. So can another name for the window or the document: `defaultView`, `contentWindow` and `contentDocument` are not allowed on any object, `document` is not stored under another name, and `import.meta` is not used as a value. Use fixed property names, like `window.innerWidth`, `document.title` and `import.meta.url`.

### No Node APIs `[security:node]`

Tool code runs in the browser, and its tests need nothing from Node. `process`, `require`, `module`, `Bun`, `Deno`, `import.meta.dirname`, `import.meta.filename` and `import.meta.resolve` are not allowed, in `headless.ts`, unit tests, browser tests and benchmark flows too. Take data through the bridge, and read test fixtures with the helpers of `@openware/e2e` and `@openware/tool-sdk/testing`. The owner's `vite.config.ts` names its folder with `import.meta.dirname`.

### Workers and URLs from the tool's own files `[security:worker]` `[security:asset-url]`

Create a worker only from a relative path in the tool:

```ts
const worker = new Worker(new URL("./render-worker.ts", import.meta.url), { type: "module" });
```

The build bundles the file that `new URL("...", import.meta.url)` names, in a worker or anywhere else. The path is a relative string literal, not a template with `${...}`, and names a file of the tool that has a role in `structure.yaml` and is no test or benchmark, with its extension. The build strips types before it looks for these URLs, so parentheses and type assertions such as `import.meta.url as string` or `new (URL)(...)` change nothing: the same rules apply.

```ts
// Bad
const data = new URL("../../../../../package.json", import.meta.url);
const icon = new URL(`./icons/${name}.ts`, import.meta.url);
```

### Readable source `[security:long-line]` `[security:encoded-string]` `[security:escapes]` `[security:decode]`

Source must stay readable. These are not allowed: lines over 400 characters, string or template literals over 256 characters that look like base64 or hex, more than 20 `\x` or `\u` escapes in one file, `String.fromCharCode`, `String.fromCodePoint` and `atob`. To decode bytes, use `new TextDecoder().decode(bytes)`.

### index.html `[security:inline-script]` `[security:external-source]` `[security:event-attribute]` `[security:javascript-url]` `[security:html-element]` `[security:malformed-html]` `[security:meta-refresh]`

A tool's `index.html` loads its code with `<script type="module" src="/src/main.tsx"></script>`, with nothing between the two tags, not even a comment. Inline `<script>` code, `src` or `href` values that point to another origin (`http:`, `https:`, `//`), `on*` event attributes, `srcdoc` attributes and `javascript:` URLs are not allowed. The only `<script src>` is the entry, `/src/main.tsx`. A `<link href>` names a file of the tool that has a role and is no test, such as `/src/main.css`.

The page holds only `<html>`, `<head>`, `<meta>`, `<title>`, `<link>`, `<style>`, `<body>`, `<div>`, `<script>` and `<a>`; everything the user sees is rendered by Solid components. `<meta http-equiv="refresh">` is not allowed.

The checker reads the page as a browser does, and refuses markup that browsers could read differently. Write each tag as `<name attribute="value">`, with spaces between attributes, and write a literal `<` in text as `&lt;`.

```html
<!-- Bad -->
<script/src="/src/main.tsx"></script>

<!-- Good -->
<script type="module" src="/src/main.tsx"></script>
```

## Ratchet

The harness compares architecture metrics of a submission with `main`. A submission that makes `duplicated_lines`, `import_cycles` or `baseline_entries` worse fails; the others grow with any new code, so they are reported and fail nothing. Quality is measured from the functions a change adds or modifies ([scoring.md](scoring.md#value)). `pnpm structure metrics --json` prints them per tool:

| Metric | Meaning |
|---|---|
| `duplicated_lines` | Lines that jscpd finds duplicated in `src/` and `crates/*/src/`, tests excluded |
| `largest_file_lines` | Lines of the largest source file, tests excluded |
| `deepest_import_chain` | Imports in the longest chain of relative imports between the tool's files, ignoring the back edges of cycles |
| `import_cycles` | Groups of files that import each other, and files that import themselves |
| `shared_exports` | Runtime exports in `src/shared/*.ts` |
| `average_complexity` | Mean cyclomatic complexity per function in TypeScript source, rounded to two decimals |
| `functions` | Functions counted for that mean |
| `baseline_entries` | Baseline entries for the tool's files |

With `--json`, the output also lists `function_complexity` per tool: each TypeScript source function's file, name, first and last line and cognitive complexity, the measure of the `complexity` limit.

### Baseline

When the owner tightens `structure.yaml`, existing code that breaks the new rule goes into [`structure-baseline.yaml`](../structure-baseline.yaml) instead of failing every submission. Each entry accepts up to `count` findings of `rule` in `file`. `pnpm structure check` applies the baseline. The harness passes the files a submission changes with `--changed`, so those files must follow every rule. Clearing a baseline entry earns maintenance value.

## Commands

| Command | What it does |
|---|---|
| `pnpm structure check [paths...]` | Runs the structure rules on `tools/`. With paths, it checks only the tools they lie in and reports only those paths. Add `--json` for machine output. |
| `pnpm structure check --changed <file>` | Applies the baseline, except to the paths listed in `<file>`, one repository-relative path per line. Rules that judge a file by itself look only at those paths. |
| `pnpm structure check --no-baseline` | Reports every finding, including those the baseline accepts. |
| `pnpm structure check:deps [tools/<tool>...]` | Runs the import rules through dependency-cruiser. The rules are generated from `structure.yaml` and `projects.yaml`. |
| `pnpm structure check:policy` | Checks that every dependency uses `catalog:`, that versions are pinned, and that each tool uses only its project's `allowed_packages`. For a native tool, its `Cargo.toml` pins each crate with `=x.y.z` from crates.io, has no `[patch]` or `[replace]` section, lists exactly the project's `allowed_packages` beside `openware-native`, and forbids unsafe code. `packages/native-sdk/Cargo.toml` and the Openware app's `apps/desktop/Cargo.toml` are checked the same way, without the allowlist. |
| `pnpm structure check:knip [tools/<tool>...]` | Finds unused files and exports, and imports of unlisted packages. |
| `pnpm structure check:security [paths...]` | Runs the security rules on `tools/`. With paths, it scans only the tools they lie in and reports only those paths. With `--changed <file>`, it scans only the files listed in `<file>`. Add `--json` for machine output. |
| `pnpm structure check:rust` | Runs `cargo clippy --all-targets -- -D warnings` and `cargo fmt --check`. |
| `pnpm structure new feature <tool> <feature>` | Creates `features/<feature>/` with `index.ts` and a panel component with its test. |
| `pnpm structure new logic <tool> <feature> <name>` | Creates `logic/<name>.ts` and its test. |
| `pnpm structure new component <tool> <feature> <Name>` | Creates `ui/<name>.tsx` and its test. |
| `pnpm structure metrics [tools...]` | Prints the ratchet metrics per tool as a table. Add `--json` for machine output. |
| `pnpm structure baseline write` | Owner command: records the current findings of `check` in `structure-baseline.yaml`. |
| `pnpm structure new tool <tool> "<Name>"` | Owner command: creates `tools/<tool>/` with `tool.yaml`, `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/main.css`, `src/text.ts` and `locales/en.json`. The owner then adds the project to `product/projects.yaml`. |
| `pnpm structure new crate <tool> <name>` | Owner command, as `Cargo.toml` and `Cargo.lock` are owner files: creates `crates/<name>/` with `Cargo.toml` and `src/lib.rs`, under a name no other crate in the workspace has. `cargo check --offline -p <name>` then adds the crate to `Cargo.lock`, which `build:wasm` needs. |

Commands exit with 0 when everything passes, 1 when there are findings and 2 on a usage error. Scaffolded files pass the checker as they are. A new feature still has to be placed in the frame. The scaffolding commands write browser files, so they refuse a native tool. A logic or component name can be given in kebab-case, as the file is named; a name such as `PDFViewer`, whose file name would lead to a different export, is refused with the spelling to use.
