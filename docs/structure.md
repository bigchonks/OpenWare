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
  tool.yaml                   manifest: id, name, capabilities
  package.json, tsconfig.json, index.html, vite.config.ts
  src/
    main.tsx                  mounts features, nothing else
    main.css
    features/<feature>/       one directory per spec feature (pdf.merge -> features/merge/)
      index.ts                the feature's public surface, re-exports only
      state.ts                the feature's state
      ui/                     Solid components, one per file
      logic/                  pure functions, one per file
    shared/                   code used by two or more features of this tool
  crates/<crate>/             optional Rust crates compiled to WebAssembly
    Cargo.toml
    src/lib.rs                re-exports only
    src/<module>.rs
    benches/
  tests/e2e/<feature>/        browser tests
  bench/                      benchmark files
```

A unit test sits next to the file it tests: `merge-pages.ts` and `merge-pages.test.ts`.

## Where code goes

There is one correct place for every piece of code.

| The code is | It goes in |
|---|---|
| Used by one feature | That feature's `logic/` (functions) or `ui/` (components) |
| Used by two or more features of one tool | The tool's `src/shared/` |
| A helper used only inside one file | That file, without `export` |
| Reads or changes state, calls the platform | The feature's `state.ts` or a component |
| Heavy processing, where benchmarks justify it | A crate under `crates/`, called from `logic/` |

## Rules

The name in brackets is the rule id that appears in checker errors.

### Every file has a place `[unknown-file]`

Every file under `tools/` must match a role in `structure.yaml`. Any other file fails.

Bad: `tools/pdf-toolkit/src/utils/helpers.ts`

Good: `tools/pdf-toolkit/src/features/merge/logic/parse-range.ts`

### Names `[naming]` `[export-name]`

File and directory names are kebab-case. Rust modules are snake_case. A file is named after its export: `merge-pages.ts` exports `mergePages`, and `page-list.tsx` exports `PageList`.

```ts
// Bad: logic/mergePages.ts
export function merge() {}

// Good: logic/merge-pages.ts
export function mergePages() {}
```

### One export per file `[exports-one]`

A `logic/` or `shared/` file exports one function. A `ui/` file exports one component. Types and interfaces may be exported next to it. Default exports are not allowed.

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

`logic/` files take data in and return data. They never use the DOM, the network, storage, timers, randomness or the clock. The banned names are `impure_globals` and `impure_members` in `structure.yaml`, such as `window`, `document`, `fetch`, `localStorage`, `setTimeout`, `Date.now` and `Math.random`.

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
| `src/main.tsx` | feature `index.ts`, `main.css`, `@suite/tool-sdk`, `solid-js` |
| feature `index.ts` | the feature's components, logic and state |
| `ui/*.tsx` | components, component styles, logic, state, shared, `@suite/tool-sdk`, `solid-js`, allowed packages |
| `state.ts` | logic, shared, `@suite/tool-sdk`, `solid-js`, allowed packages |
| `logic/*.ts` | logic, shared, crates, allowed packages |
| `shared/*.ts` | shared, allowed packages |
| `*.test.ts(x)` | components, logic, state, shared, `@suite/tool-sdk`, `@suite/tool-sdk/testing`, `solid-js`, `@solidjs/testing-library`, `vitest` |
| `tests/e2e/**` | `@playwright/test`, `@suite/e2e` |
| `vite.config.ts` | `@suite/tool-build` |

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

A feature imports only its own files and `shared/`. When two features need the same function, move it to `shared/`.

```ts
// Bad: features/split/logic/split-pages.ts
import { parseRange } from "../../merge/logic/parse-range.ts";

// Good: features/split/logic/split-pages.ts
import { parseRange } from "../../../shared/parse-range.ts";
```

### Stay inside your tool `[import-escapes-tool]`

Relative imports may not leave `tools/<tool-id>/`. Use packages for anything outside the tool.

```ts
// Bad
import { connect } from "../../../../packages/tool-sdk/src/index.ts";

// Good
import { connect } from "@suite/tool-sdk";
```

### Shared code is shared `[shared-min-features]`

Every file in `shared/` must be imported by at least two features. Tests do not count. If only one feature uses it, move it into that feature's `logic/`, together with its test.

### Tests and styles sit next to their file `[requires-sibling]`

`page-list.test.tsx` needs `page-list.tsx` in the same folder. `page-list.css` needs `page-list.tsx`.

### Size limits `[max-lines]` `[function-lines]` `[params]` `[complexity]`

| Limit | Value |
|---|---|
| `main.tsx` | 60 lines |
| A component | 250 lines |
| A logic, state or shared file, or a stylesheet | 200 lines |
| A Rust module or benchmark | 300 lines |
| A function | 60 lines, not counting blank lines (tests are exempt) |
| Parameters per function | 4 |
| Cognitive complexity per function | 15 |

When a function needs more than four values, pass one object with named fields. When a function grows too complex, return early and move branches into smaller functions.

### No switched-off checks `[forbidden-comment]` `[no-any]`

These comments are never allowed: `biome-ignore`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` and `eslint-disable`. The `any` type is not allowed, in tests too.

```ts
// Bad
export function parse(data: any) {}

// Good
export function parse(data: unknown) {}
```

Fix the code the check reports instead of switching the check off.

### Safe Rust `[rust-forbid-unsafe]` `[rust-unsafe]` `[rust-forbidden-attribute]`

Every crate's `lib.rs` starts with `#![forbid(unsafe_code)]`. The `unsafe` keyword is not allowed. Attributes that switch lints off, `#[allow(...)]` and `#[expect(...)]`, are not allowed either. Clippy runs with warnings as errors and bans `unwrap` and `expect` outside tests.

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

### No unused code

knip reports unused files, exports and dependencies. Delete what nothing uses, or remove its `export`.

## Commands

| Command | What it does |
|---|---|
| `pnpm structure check [paths...]` | Runs every rule above on `tools/`, or only reports the given paths. Add `--json` for machine output. |
| `pnpm structure check:deps` | Runs the import rules through dependency-cruiser. The rules are generated from `structure.yaml` and `projects.yaml`. |
| `pnpm structure check:policy` | Checks that every dependency uses `catalog:`, that versions are pinned, and that each tool uses only its project's `allowed_packages`. |
| `pnpm structure check:knip` | Finds unused files, exports and dependencies. |
| `pnpm structure check:rust` | Runs `cargo clippy --all-targets -- -D warnings` and `cargo fmt --check`. |
| `pnpm structure new feature <tool> <feature>` | Creates `features/<feature>/` with `index.ts` and a panel component with its test. |
| `pnpm structure new logic <tool> <feature> <name>` | Creates `logic/<name>.ts` and its test. |
| `pnpm structure new component <tool> <feature> <Name>` | Creates `ui/<name>.tsx` and its test. |
| `pnpm structure new crate <tool> <name>` | Creates `crates/<name>/` with `Cargo.toml` and `src/lib.rs`. |

Commands exit with 0 when everything passes, 1 when there are findings and 2 on a usage error. Scaffolded files pass the checker as they are. A new feature still has to be mounted in `src/main.tsx`.
