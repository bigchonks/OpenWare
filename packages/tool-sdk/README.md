# @suite/tool-sdk

The only way a tool reaches anything outside its own frame. A tool runs in a sandboxed iframe on its own origin. The SDK connects it to the shell, and the shell answers each call if the tool declared the capability in `tool.yaml`.

Tools use the SDK. They never change it. Its public interface only grows: existing calls never change shape. The reports in [`api/`](api/) record the interface, and CI fails if it changes without an updated report.

## Connect

Call `connect()` once, at startup:

```ts
import { connect } from "@suite/tool-sdk";

const suite = await connect();
```

`connect()` applies the shell's theme tokens to the page and keeps them in sync. It fails with `UNAVAILABLE` when the page is not inside the shell.

## Capabilities

Declare each capability in `tool.yaml`. The project must allow it in `product/projects.yaml`. A call without the capability fails with `CAPABILITY_DENIED`.

| Capability | Calls | Notes |
|---|---|---|
| `files.open` | `suite.files.open({ accept, multiple })` | Shows the file picker. Returns `[]` when the user cancels. |
| `files.save` | `suite.files.save({ name, data, type })` | Downloads the file to the user's device. |
| `storage.scratch` | `suite.scratch.read`, `write`, `delete`, `list`, `usage` | Private files for this tool, 50 MB by default. Paths use letters, digits, `.`, `_`, `-` and `/`. |
| `ui.theme` | `suite.ui.theme()`, `suite.ui.onThemeChange(listener)` | Tokens are also set as `--suite-<name>` CSS custom properties. |
| `ui.toast` | `suite.ui.toast(message, kind)` | `kind` is `info`, `success` or `error`. |
| `ui.dialog` | `suite.ui.dialog({ title, message, confirmLabel, cancelLabel, tone })` | Resolves to `true` when the user confirms. |
| `telemetry.event` | `suite.telemetry.event(name, props)` | `name` must be listed in `telemetry_events` in `tool.yaml`. |
| `user.current` | `suite.user.current()` | `{ id, displayName, plan }` or `null`. Never tokens. |
| `entitlements.check` | `suite.entitlements.check(feature)` | Whether the user's plan includes a feature. |
| `cloud.list` | `suite.cloud.list({ accept })` | The user's cloud files. |
| `cloud.open` | `suite.cloud.open(id?)` | Without an id, the shell shows its own picker. Returns `null` when cancelled. |
| `cloud.save` | `suite.cloud.save({ name, data, type, id })` | Returns the file id. Pass `id` to overwrite. |
| `render.submit` | `suite.render.submit(kind, input, options)` | Queues a server render job. Returns the job id. |

Binary data can be an `ArrayBuffer`, a `Uint8Array` or a `Blob`. The shell copies it, so later changes in the tool do not affect what was sent.

Check whether a capability was granted with `suite.has("cloud.save")`.

## Errors

Failed calls reject with a `SuiteError`. Its `code` is one of:

| Code | Meaning |
|---|---|
| `CAPABILITY_DENIED` | The capability is not declared in `tool.yaml`. |
| `INVALID_REQUEST` | A parameter is missing, has the wrong type or breaks a limit. The message names it. |
| `CANCELLED` | The user cancelled. |
| `NOT_FOUND` | The requested file does not exist. |
| `QUOTA_EXCEEDED` | Scratch storage is full. |
| `UNAVAILABLE` | The shell cannot serve the call right now. |
| `TIMEOUT` | The shell did not answer within 60 seconds. Calls that wait for the user never time out. |
| `INTERNAL` | The shell failed. Details are not passed to the tool. |

```ts
import { isSuiteError } from "@suite/tool-sdk";

try {
	await suite.scratch.write("draft.json", bytes);
} catch (error) {
	if (isSuiteError(error) && error.code === "QUOTA_EXCEEDED") await suite.ui.toast("Storage is full", "error");
	else throw error;
}
```

## Unit tests

`@suite/tool-sdk/testing` provides an in-memory shell. It applies the same capability and parameter checks as the real shell.

```ts
import { createFakePlatform, fakeFile } from "@suite/tool-sdk/testing";

const platform = createFakePlatform({ capabilities: ["files.open", "ui.toast"] });
platform.queueFiles(fakeFile("a.txt", "hello", "text/plain"));

const files = await platform.suite.files.open();
await platform.suite.ui.toast("Opened");

expect(platform.toasts).toEqual([{ message: "Opened" }]);
```

Options set the starting state: `capabilities` (default: all), `telemetryEvents` (default: any name), `user`, `entitlements`, `cloud`, `theme`, `scratchQuota` and `answerDialog`. The platform records `saved`, `toasts`, `dialogs`, `events`, `renderJobs` and every call in `calls`, and holds `scratch` and `cloud` as maps you can inspect or fill.

Browser tests run against the real shell. See `tools/example/tests/e2e` and `@suite/e2e`.

## Commands

| Command | Does |
|---|---|
| `pnpm --filter @suite/tool-sdk test` | Runs the unit tests. |
| `pnpm --filter @suite/tool-sdk api` | Regenerates the API reports after an intended change. |
| `pnpm --filter @suite/tool-sdk api:check` | Fails if the public interface differs from the reports. |
