# @openware/tool-sdk

The only way a tool reaches anything outside its own frame. A tool runs in a sandboxed iframe on its own origin. The SDK connects it to the shell, and the shell answers each call if the tool declared the capability in `tool.yaml`.

Tools use the SDK. They never change it. Its public interface only grows: existing calls never change shape. The reports in [`api/`](api/) record the interface, and CI fails if it changes without an updated report.

## Connect

Call `connect()` once, at startup:

```ts
import { connect } from "@openware/tool-sdk";

const openware = await connect();
```

`connect()` applies the shell's theme tokens to the page and keeps them in sync. It fails with `UNAVAILABLE` when the page is not inside the shell. The shell covers the tool with a loading screen until `connect()` reaches it, and offers a reload when that takes more than 15 seconds.

On a touch screen `connect()` also turns a long press into a right-click, keeps hover events from a finger, and closes the open menu bar once an item ran ([phones](../../docs/styling.md#phones)).

## Theme tokens

With the `ui.theme` capability, every token is set on the page as a `--openware-<name>` CSS custom property, for example `var(--openware-surface)`. The shell has one theme, dark, and a browser tool always receives it. Native tools and the subnet site also use the light theme. Style a tool only with these tokens so it matches the shell in both themes.

Token names are additive only: a name is never renamed or removed, and new names may be added. Values can change in any release, so do not copy them into a tool.

Every browser tool also inherits Openware stylesheet, `styles/openware.css` (exported as `@openware/tool-sdk/styles.css`), which `@openware/tool-build` adds to the tool's entry. It styles the shared parts, such as buttons, the toolbar and menus, from these tokens, in the `openware` cascade layer, so a tool's own rules override it. [docs/styling.md](../../docs/styling.md) lists its classes.

Both themes pass WCAG 2.2 AA, checked by `src/theme.test.ts`. `text` and `text-muted` reach 4.5:1 on every surface, including `surface-hover` and `surface-active`. `accent` reaches 4.5:1 as link text on `bg`, `surface`, `surface-raised` and `surface-hover`, `accent-text` on `accent`, `accent-hover` and `accent-active`, and `accent-fill-text` on every `accent-fill` state, and `danger-fill-text` on every `danger-fill` state. Primary buttons use the `accent-fill` family, destructive buttons the `danger-fill` family. Each status colour reaches 4.5:1 on `bg`, `surface`, `surface-raised`, `surface-hover` and its own `-subtle` background. `border-strong` and `focus` reach 3:1 against `bg`, `surface`, `surface-raised`, `surface-sunken` and `surface-hover`. Use `surface-active` only as a fill behind `text` or `text-muted`: accent, status and outline colours are not checked on it.

### Colours and shadows

| Name | Purpose | Dark | Light |
|---|---|---|---|
| `bg` | Page background. | `#0c0d12` | `#f4f4f4` |
| `surface` | Panels and toolbars. | `#13151c` | `#ffffff` |
| `surface-raised` | Cards, popovers and menus. | `#1a1d27` | `#ffffff` |
| `surface-sunken` | Inputs and wells. | `#08090d` | `#f0f0f0` |
| `surface-hover` | Background of a hovered row or control. | `#222633` | `#ebebeb` |
| `surface-active` | Background of a pressed row or control. | `#2b3040` | `#e1e1e1` |
| `overlay` | Backdrop behind a modal. | `rgb(3 4 8 / 0.7)` | `rgb(0 0 0 / 0.4)` |
| `text` | Main text. | `#eef0f7` | `#1f1f1f` |
| `text-muted` | Secondary text, readable on every surface. | `#a8aec2` | `#5c5c5c` |
| `text-subtle` | Placeholders and disabled text. Readable on `bg`, `surface` and `surface-sunken`. | `#8b92a8` | `#6b6b6b` |
| `text-inverse` | Text on a `text` coloured or status coloured fill. | `#0c0d12` | `#ffffff` |
| `border` | Dividers. Decorative only. | `#252a37` | `#dadada` |
| `border-strong` | Outlines of inputs and controls. | `#717a94` | `#828282` |
| `accent` | Links, selected items and focus. | `#a497ff` | `#5341d6` |
| `accent-text` | Text on an `accent` fill. | `#0c0d12` | `#ffffff` |
| `accent-hover` | Accent fill on hover. | `#b8adff` | `#4534bd` |
| `accent-active` | Accent fill while pressed. | `#cbc3ff` | `#3829a0` |
| `accent-subtle` | Background of a selected row. | `#1d1a3d` | `#eeebff` |
| `accent-fill` | Primary button background. | `#6652f0` | `#5b47e0` |
| `accent-fill-hover` | Primary button on hover. | `#5a45e0` | `#4d3acb` |
| `accent-fill-active` | Primary button while pressed. | `#4d3acb` | `#4130b0` |
| `accent-fill-text` | Text on a primary button. | `#ffffff` | `#ffffff` |
| `focus` | Focus outline. | `#a497ff` | `#5341d6` |
| `danger` | Error text and destructive actions. | `#f8807a` | `#c12115` |
| `danger-subtle` | Background of an error message. | `#3a1618` | `#fde9e7` |
| `danger-fill` | Destructive button background. | `#d6323a` | `#c12115` |
| `danger-fill-hover` | Destructive button on hover. | `#c12b33` | `#a81c12` |
| `danger-fill-active` | Destructive button while pressed. | `#aa252c` | `#8f180f` |
| `danger-fill-text` | Text on a destructive button. | `#ffffff` | `#ffffff` |
| `success` | Success text. | `#56d695` | `#0a7637` |
| `success-subtle` | Background of a success message. | `#10301f` | `#e2f8eb` |
| `warning` | Warning text. | `#f0b54c` | `#84580b` |
| `warning-subtle` | Background of a warning message. | `#362710` | `#fdf1dd` |
| `info` | Information text. | `#5cb8f5` | `#0e59af` |
| `info-subtle` | Background of an information message. | `#10293b` | `#e7f2fd` |
| `shadow-small` | Shadow of buttons and small cards. | `0 1px 2px rgb(0 0 0 / 0.5)` | `0 1px 2px rgb(0 0 0 / 0.08)` |
| `shadow` | Shadow of popovers and toasts. | `0 8px 24px rgb(0 0 0 / 0.55)` | `0 4px 16px rgb(0 0 0 / 0.12)` |
| `shadow-large` | Shadow of dialogs. | `0 20px 48px rgb(0 0 0 / 0.65)` | `0 12px 32px rgb(0 0 0 / 0.16)` |

### Type, space, shape, motion and layers

These are the same in both themes.

| Name | Purpose | Dark and light |
|---|---|---|
| `font-sans` | Interface text. | `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` |
| `font-mono` | Code and numbers in columns. | `ui-monospace, "SF Mono", Menlo, Consolas, monospace` |
| `font-size-xs` | Badges and fine print. | `11px` |
| `font-size-sm` | Secondary text and labels. | `12px` |
| `font-size-md` | Default interface text. | `14px` |
| `font-size-lg` | Lead text. | `16px` |
| `font-size-xl` | Small headings. | `20px` |
| `font-size-2xl` | Section headings. | `24px` |
| `font-size-3xl` | Page headings. | `32px` |
| `font-size-4xl` | Hero headings. | `44px` |
| `font-weight-regular` | Body text. | `400` |
| `font-weight-medium` | Labels and buttons. | `500` |
| `font-weight-bold` | Headings. | `700` |
| `line-height-tight` | Headings and controls. | `1.2` |
| `line-height` | Body text. | `1.5` |
| `space-1`, `space-2`, `space-3`, `space-4`, `space-5`, `space-6` | Gaps and padding on a 4px scale. | `4px`, `8px`, `12px`, `16px`, `20px`, `24px` |
| `space-8`, `space-10`, `space-12`, `space-16` | Larger gaps between sections. | `32px`, `40px`, `48px`, `64px` |
| `radius-small` | Badges, menu items and small inner corners. | `4px` |
| `radius` | Inputs, icon buttons, cards and panels. | `8px` |
| `radius-large` | Dialogs and large cards. | `12px` |
| `radius-full` | Buttons and pills. | `999px` |
| `control-height-small` | Compact buttons and inputs. | `24px` |
| `control-height` | Default buttons and inputs. | `32px` |
| `control-height-large` | Prominent buttons. | `40px` |
| `duration-fast` | Hover and focus changes. | `120ms` |
| `duration` | Panels and toasts moving in or out. | `200ms` |
| `easing` | Timing function for transitions. | `cubic-bezier(0, 0, 0.2, 1)` |
| `z-header` | Sticky headers. | `100` |
| `z-modal` | Modal layers. | `200` |
| `z-toast` | Toasts, above everything else. | `300` |

Turn transitions off under `@media (prefers-reduced-motion: reduce)`.

## Text in the person's language

A tool keeps its text in `locales/`, one catalog for each of Openware's languages, and makes its `t` in `src/text.ts` ([docs/languages.md](../../docs/languages.md)):

```ts
import { createText } from "@openware/tool-sdk/text";
import en from "../locales/en.json" with { type: "json" };

export const t = createText(en);
```

`t("edit.undo")` gives the text in the language the shell is shown in, and `t("tracks.count", { count: 3 })` fills a text's `{places}` and picks its plural form. `connect` follows the shell's language and fetches the catalog the build holds for it, so a tool does nothing more. `@openware/tool-sdk/text` also has `language()`, `direction()`, `LANGUAGES` and `pseudo(text)`; `openware.ui.language()` and `openware.ui.onLanguageChange` give the shell's choice to a tool that needs it for something else.

## Capabilities

Declare each capability in `tool.yaml`. The project must allow it in `product/projects.yaml`. A call without the capability fails with `CAPABILITY_DENIED`.

| Capability | Calls | Notes |
|---|---|---|
| `files.open` | `openware.files.open({ accept, multiple })`, `openware.files.onOffered(listener)` | Lets the user choose files: from this device, or, signed in, also from their cloud files. The tool gets the same answer either way. Returns `[]` when the user cancels. `accept` lists extensions (`.pdf`), MIME types (`application/pdf`) and type families (`image/*`); case does not matter. Files the user handed to the tool from the Files page or another app come back at once, without the picker, when they match `accept`: every one with `multiple`, else the first, and the rest keep waiting. `onOffered` hears that such files arrived, with the first one's `name` and `type` and their `count`: call `open` in the listener to take them at once, so the user need not ask for them. An offer that came before the listener was registered still reaches it. |
| `files.save` | `openware.files.save({ name, data, type })` | Saves the file where the user wants it: signed out as a download, signed in in a folder of their cloud files or as a download, which Openware asks. Files saved right after each other go to the same place. `false` when the user cancels or the file could not be saved, which Openware then says. |
| `files.send` | `openware.files.send([{ name, data, type }, ...])` | Sends 1 to 50 files the tool made to another app, which opens with them, such as a selection or each track of a project. Nothing is downloaded. The shell finds the apps that open every file (`opens` in their `tool.yaml`) and asks the user which one where there is a choice: on the website always, since the app opens in this tab in the tool's place, and in a desktop window when more than one installed app takes the files. Resolves with `{ sent, app }`: the name of the app the files went to, or `sent: false` and `app: null` when the user cancelled or no app opens them, which the shell says in a notice. |
| `audio.record` | `openware.microphone.list()`, `openware.microphone.record({ name, hear, ended })`, `openware.microphone.onChange(listener)` | Records from a microphone, once the person allows it. `record` resolves with what stops it, and rejects with `CANCELLED` when it is not allowed, `NOT_FOUND` without a microphone and `UNAVAILABLE` when it cannot be used. `hear` gets each piece of sound: samples from -1 to 1 of two channels, one after another, and the second it was heard at. More in [platform.md](../../docs/platform.md#recording). |
| `files.print` | `openware.files.print({ name, data })` | Opens the browser's print dialog on a PDF the tool made, each page at its own size. `name` is what the print job is called. A tool's own `window.print()` does nothing in its frame. Resolves once the dialog was asked for: no browser tells whether the user printed or cancelled. Data that is no PDF, or a PDF that is damaged or has a password, fails with `INVALID_REQUEST`, and a call while another document is being prepared with `UNAVAILABLE`. Preparing a long document can take a while in some browsers, so show progress until the call resolves. |
| `storage.scratch` | `openware.scratch.read`, `write`, `delete`, `list`, `usage` | Private files for this tool: 1 GB in at most 2,000 files. A write over either limit fails with `QUOTA_EXCEEDED`; replacing or deleting a file always works. Paths use letters, digits, `.`, `_`, `-` and `/`. |
| `ui.theme` | `openware.ui.theme()`, `openware.ui.onThemeChange(listener)` | Tokens are also set as `--openware-<name>` CSS custom properties. |
| `ui.toast` | `openware.ui.toast(message, kind)` | `kind` is `info`, `success` or `error`. Errors stay until the user dismisses them; the others close after 5 seconds. |
| `ui.dialog` | `openware.ui.dialog({ title, message, confirmLabel, cancelLabel, tone })` | Resolves to `true` when the user confirms. |
| `telemetry.event` | `openware.telemetry.event(name, props)` | `name` must be listed in `telemetry_events` in `tool.yaml`. The shell sends up to 20 events at once and then one a second; events beyond that are dropped, and the call still resolves. Report what the user did, not every pointer move or frame. |
| `user.current` | `openware.user.current()` | The signed-in account as `{ id, displayName, plan }`, or `null` when nobody is signed in. `plan` is `free` or `openware`. Never tokens. |
| `entitlements.check` | `openware.entitlements.check(feature)` | Whether the user's plan includes a feature. |
| `cloud.list` | `openware.cloud.list({ accept })` | The signed-in user's cloud files, most recently changed first. `accept` keeps the matching files, with the same entries as for `files.open`. |
| `cloud.open` | `openware.cloud.open(id?)` | Without an id, the shell shows its own picker. Returns `null` when cancelled. |
| `cloud.save` | `openware.cloud.save({ name, data, type, id })` | Returns the file id. Pass `id` to overwrite. Each account has 1 GB and at most 10,000 files, and a file can be at most 100 MB. |
| `render.submit` | `openware.render.submit(kind, input, options)` | Queues a server render job. Returns the job id. |
| `session.state` | `openware.session.load()`, `openware.session.save(state, { title })` | The state of the session the app runs in: a small JSON document that describes the work, which the shell keeps so that its sessions sidebar can reopen the session, for a signed-in person on any computer. `load` gives the state the session was last saved with, or `null` for a new session: call it once, at start. Call `save` whenever the work changes; the shell keeps the latest and uploads it after changes settle, so calling often is fine. Keep the state small and reference assets instead of embedding their bytes: a cloud file id from `cloud.save`, a scratch path or a file name. Openware saves the scratch files the state names by their path with the session, each once, and `scratch.read` gives them on any computer. The path of such a file has to hold the SHA-256 of its bytes as 64 lower-case hex digits, as in `{"name": "beach.png", "scratch": "files/<sha-256>.png"}`: other people can write in a shared document, so Openware sends no other file with it. It calls the file by the `name` beside its path. Check a state before you use it: take only paths of the kind the app itself makes. One of more than 100 MB, or more than the account has room for, stays on the device, which Openware says. `title`, 1 to 120 characters, names the session in the sidebar, such as the document's name. |
| `session.live` | `openware.session.follow({ current, apply })`, `openware.session.showPlace(place)`, `openware.session.onPeople(listener)` | Lets people work on one document at the same time. When somebody changes it, the SDK asks `current` for the app's state, merges the change into it and hands the result to `apply`. `showPlace` tells the others what the person has selected, and `onPeople` gives everyone else's name, colour and place. The rest is in [platform.md](../../docs/platform.md#working-together). `mergeStates` of `@openware/tool-sdk/merge` undoes a person's own step and leaves other people's work. |

Binary data can be an `ArrayBuffer`, a `Uint8Array` or a `Blob`. The shell copies it, so later changes in the tool do not affect what was sent.

Check whether a capability was granted with `openware.has("cloud.save")`.

The shell answers `user.current` and `cloud.*` from real accounts: people sign in to the shell, and cloud files are stored in their account. A tool never sees how they signed in. When nobody is signed in, `user.current` returns `null`. `cloud.save`, and `cloud.open` without an id, then offer the person Openware's sign-in first, so a tool needs no sign-in control and keeps its cloud commands enabled. A person who turns the offer down, and every other `cloud.*` call, gets `UNAVAILABLE`. Read `user.current` again after a cloud call: the person may have signed in. A full account fails `cloud.save` with `QUOTA_EXCEEDED`. In the harness, nobody is signed in unless a browser test signs in with `signIn` from `@openware/e2e`. The shell answers `entitlements.check` with `false` for every feature, and accepts `render.submit` jobs without running them.

## Errors

Failed calls reject with an `OpenwareError`. Its `code` is one of:

| Code | Meaning |
|---|---|
| `CAPABILITY_DENIED` | The capability is not declared in `tool.yaml`. |
| `INVALID_REQUEST` | A parameter is missing, has the wrong type or breaks a limit. The message names it. |
| `CANCELLED` | The user cancelled. |
| `NOT_FOUND` | The requested file does not exist. |
| `QUOTA_EXCEEDED` | Scratch or cloud storage is full, a cloud file is too large, or the account holds too many cloud files. |
| `UNAVAILABLE` | The shell cannot serve the call right now. |
| `TIMEOUT` | The shell did not answer within 60 seconds. Calls that wait for the user or move a file never time out: `files.open`, `files.save`, `files.send`, `files.print`, `ui.dialog`, `cloud.open` and `cloud.save`. |
| `INTERNAL` | The shell failed. Details are not passed to the tool. |

```ts
import { isOpenwareError } from "@openware/tool-sdk";

try {
	await openware.scratch.write("draft.json", bytes);
} catch (error) {
	if (isOpenwareError(error) && error.code === "QUOTA_EXCEEDED") await openware.ui.toast("Storage is full", "error");
	else throw error;
}
```

## Unit tests

`@openware/tool-sdk/testing` provides an in-memory shell. It applies the same capability and parameter checks as the real shell. Its cloud storage follows the shell's rules too: `cloud.*` calls fail with `UNAVAILABLE` while `user` is `null`, `cloud.list` puts the most recently changed file first, and `cloud.save` fails with `QUOTA_EXCEEDED` for a file over 100 MB or an account over 1 GB.

```ts
import { createFakePlatform, fakeFile } from "@openware/tool-sdk/testing";

const platform = createFakePlatform({ capabilities: ["files.open", "ui.toast"] });
platform.queueFiles(fakeFile("a.txt", "hello", "text/plain"));

const files = await platform.openware.files.open();
await platform.openware.ui.toast("Opened");

expect(platform.toasts).toEqual([{ message: "Opened" }]);
```

`platform.offerFile(fakeFile(...))` hands the tool a file as another app does: the tool hears `onOffered`, and its next `files.open` call returns the file when `accept` takes it.
`platform.offerFiles(first, second)` hands it several at once.

`files.send` goes to the app `sendsTo` names (default: `"Other app"`; `null` for none), which `platform.sendTo(name)` changes, and each call is kept in `platform.sent` with its `app` and its `files`.

A fake platform has one microphone, Test microphone. `platform.hears(sound)` lets it hear something, `platform.setMicrophone("refused")` stands for a person who does not allow it, and `platform.unplugMicrophone()` takes it away.

`files.print` keeps each PDF in `platform.printed` with its `name`, and refuses anything else as the shell does.

`session.state.load` answers `sessionState` (default: `null`, a new session), and each `session.state.save` is kept in `platform.sessionSaves` with its `state` and `title` and becomes what `load` answers next.

`platform.othersChange((state) => next)` is a change of another person to the document: the tool hears it through `session.follow`, and what it saves then is taken when it was made from the latest version, as in the shell.

Options set the starting state: `capabilities` (default: all), `telemetryEvents` (default: any name), `user`, `entitlements`, `cloud`, `theme`, `scratchQuota`, `answerDialog`, `sendsTo` and `sessionState`. The platform records `saved`, `sent`, `printed`, `toasts`, `dialogs`, `events`, `renderJobs`, `sessionSaves` and every call in `calls`, and holds `scratch` and `cloud` as maps you can inspect or fill.

Browser tests run against the real shell. See `tests/example/tests/e2e` and `@openware/e2e`, whose helpers are listed in the [miner guide](../../docs/guides/miner.md#your-own-browser-tests). Its `signIn` and `addCloudFile` helpers work against the local stack and in the harness that runs a claim's tests.

## Commands

| Command | Does |
|---|---|
| `pnpm --filter @openware/tool-sdk test` | Runs the unit tests. |
| `pnpm --filter @openware/tool-sdk api` | Regenerates the API reports after an intended change. |
| `pnpm --filter @openware/tool-sdk api:check` | Fails if the public interface differs from the reports. |

## Calls from Openware's assistant

The shell's assistant works in the open app ([platform.md](../../docs/platform.md#the-assistant)). `connect()` tells the shell that the page takes calls, and the SDK answers each one with the session given to `trackSession`: it lists, describes and runs the app's commands, reads the document and its state, and opens and saves files. The app need do nothing for it. Its interface already follows the session, so what the assistant does shows at once and is undone with the app's own Undo.

The descriptions come from `agent.json`, which `@openware/tool-build` puts beside the page from `product/agents/<project>.json`. A command the build does not have yet is not listed. Tips and the everyday commands, which the assistant gets in full at once, are in `product/agents/common.yaml`.

A session can have two more members for it. `read()` gives the document in words, a part for each paragraph, table, slide or the like, named and counted as the commands do. Without it the assistant reads the state, which is many times as long. `dismissProblem()` takes back the problem the interface shows, since a try of the assistant's that failed is not the person's problem.
