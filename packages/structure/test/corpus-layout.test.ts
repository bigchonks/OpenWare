import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
	cleanupRepos,
	exampleRepo,
	expected,
	findingsAfter,
	type MisplacedChange,
	tool,
} from "./helpers.ts";

const INSPECT = tool("src/features/inspect");
const ACCOUNT = tool("src/features/account");
const CRATE = tool("crates/example-core");
const prepend = (line: string) => (text: string) => `${line}\n${text}`;

function urlLeavingTool(form: string, expression: string): MisplacedChange {
	return {
		name: `a URL that leaves the tool with ${form}`,
		rule: "import-escapes-tool",
		file: `${ACCOUNT}/state.ts`,
		apply: (repo) =>
			repo.edit(
				`${ACCOUNT}/state.ts`,
				(text) => `${text}\nexport const manifest = ${expression};\n`,
			),
	};
}

const LAYOUT: MisplacedChange[] = [
	{
		name: "a helper file outside any role",
		rule: "unknown-file",
		file: tool("src/utils/helpers.ts"),
		message: /src\/shared\//,
		apply: (repo) => repo.write(tool("src/utils/helpers.ts"), "export function helper() {}\n"),
	},
	{
		name: "a helper next to a feature's index.ts",
		rule: "unknown-file",
		file: `${INSPECT}/helpers.ts`,
		apply: (repo) => repo.write(`${INSPECT}/helpers.ts`, "export function helper() {}\n"),
	},
	{
		name: "a stray file in the tool root",
		rule: "unknown-file",
		file: tool("notes.md"),
		apply: (repo) => repo.write(tool("notes.md"), "# Notes\n"),
	},
	{
		name: "a file directly in tools/",
		rule: "unknown-file",
		file: "tools/README.md",
		message: /tools\/<tool-id>\//,
		apply: (repo) => repo.write("tools/README.md", "# Tools\n"),
	},
	{
		name: "Rust code outside a crate",
		rule: "unknown-file",
		file: tool("src/checksum.rs"),
		message: /crates\/<crate>\/src\//,
		apply: (repo) => repo.write(tool("src/checksum.rs"), "pub fn checksum() {}\n"),
	},
	{
		name: "a file in a nested folder named dist",
		rule: "unknown-file",
		file: `${INSPECT}/logic/dist/worker.ts`,
		apply: (repo) => repo.write(`${INSPECT}/logic/dist/worker.ts`, "export function worker() {}\n"),
	},
	{
		name: "a file in a nested folder named node_modules",
		rule: "unknown-file",
		file: `${INSPECT}/ui/node_modules/helper/index.ts`,
		apply: (repo) =>
			repo.write(`${INSPECT}/ui/node_modules/helper/index.ts`, "export function helper() {}\n"),
	},
	{
		name: "a Rust module in a folder named target",
		rule: "unknown-file",
		file: `${CRATE}/src/target/mod.rs`,
		apply: (repo) => {
			repo.write(`${CRATE}/src/target/mod.rs`, "pub fn hidden() -> u32 {\n    1\n}\n");
			repo.edit(`${CRATE}/src/lib.rs`, (text) =>
				text.replace("mod adler32;", "mod adler32;\nmod target;"),
			);
		},
	},
	{
		name: "a camelCase file name",
		rule: "naming",
		file: `${INSPECT}/logic/buildSummary.ts`,
		message: /rename it to `tools\/example\/src\/features\/inspect\/logic\/build-summary\.ts`/,
		apply: (repo) =>
			repo.write(`${INSPECT}/logic/buildSummary.ts`, "export function buildSummary() {}\n"),
	},
	{
		name: "a feature directory that is not kebab-case",
		rule: "naming",
		file: tool("src/features/fileInfo/index.ts"),
		message: /features\/file-info\//,
		apply: (repo) => repo.write(tool("src/features/fileInfo/index.ts"), ""),
	},
	{
		name: "a test without the file it tests",
		rule: "requires-sibling",
		file: `${INSPECT}/logic/orphan.test.ts`,
		message: /add `.*logic\/orphan\.ts` or `.*logic\/orphan\.tsx`/,
		apply: (repo) => repo.write(`${INSPECT}/logic/orphan.test.ts`, 'import "vitest";\n'),
	},
	{
		name: "a style without its component",
		rule: "requires-sibling",
		file: `${INSPECT}/ui/stray.css`,
		apply: (repo) => repo.write(`${INSPECT}/ui/stray.css`, ".stray {}\n"),
	},
	{
		name: "a TypeScript helper in bench/",
		rule: "unknown-file",
		file: tool("bench/helpers.ts"),
		apply: (repo) => repo.write(tool("bench/helpers.ts"), "export const RUNS = 3;\n"),
	},
	{
		name: "a tool directory without tool.yaml",
		rule: "manifest",
		file: "tools/orphan",
		apply: (repo) => repo.write("tools/orphan/src/main.tsx", "export {};\n"),
	},
];

const EXPORTS: MisplacedChange[] = [
	{
		name: "a helper exported next to the logic function",
		rule: "exports-one",
		file: `${INSPECT}/logic/build-report.ts`,
		message: /move it to `tools\/example\/src\/features\/inspect\/logic\/format-line\.ts`/,
		apply: (repo) =>
			repo.edit(
				`${INSPECT}/logic/build-report.ts`,
				(text) =>
					`${text}\nexport function formatLine(item: Inspection): string {\n\treturn item.name;\n}\n`,
			),
	},
	{
		name: "a helper function exported from a component",
		rule: "exports-one",
		file: `${INSPECT}/ui/inspect-panel.tsx`,
		message: /features\/inspect\/logic\/row-label\.ts/,
		apply: (repo) =>
			repo.edit(
				`${INSPECT}/ui/inspect-panel.tsx`,
				(text) => `${text}\nexport function rowLabel(name: string): string {\n\treturn name;\n}\n`,
			),
	},
	{
		name: "two components in one file",
		rule: "exports-one",
		file: `${ACCOUNT}/ui/account-panel.tsx`,
		message: /features\/account\/ui\/account-badge\.tsx/,
		apply: (repo) =>
			repo.edit(
				`${ACCOUNT}/ui/account-panel.tsx`,
				(text) => `${text}\nexport function AccountBadge() {\n\treturn <span />;\n}\n`,
			),
	},
	{
		name: "an export named differently from its file",
		rule: "export-name",
		file: `${ACCOUNT}/logic/plan-label.ts`,
		message: /requires `planLabel`/,
		apply: (repo) =>
			repo.edit(`${ACCOUNT}/logic/plan-label.ts`, (text) =>
				text.replace("export function planLabel", "export function label"),
			),
	},
	{
		name: "a default export",
		rule: "export-name",
		file: `${INSPECT}/logic/sum-sizes.ts`,
		message: /named export/,
		apply: (repo) =>
			repo.write(
				`${INSPECT}/logic/sum-sizes.ts`,
				"export default function sumSizes(sizes: number[]): number {\n\treturn sizes.length;\n}\n",
			),
	},
	{
		name: "a logic file with no export",
		rule: "exports-one",
		file: `${INSPECT}/logic/noop.ts`,
		message: /no runtime export/,
		apply: (repo) => repo.write(`${INSPECT}/logic/noop.ts`, "function noop() {}\nnoop();\n"),
	},
	{
		name: "code in a feature's index.ts",
		rule: "reexport-only",
		file: `${INSPECT}/index.ts`,
		apply: (repo) =>
			repo.edit(`${INSPECT}/index.ts`, (text) => `${text}export const VERSION = 1;\n`),
	},
	{
		name: "an import in a feature's index.ts",
		rule: "reexport-only",
		file: `${INSPECT}/index.ts`,
		apply: (repo) =>
			repo.edit(`${INSPECT}/index.ts`, prepend('import { checksum } from "./logic/checksum.ts";')),
	},
];

const IMPORTS: MisplacedChange[] = [
	{
		name: "a feature importing another feature's logic",
		rule: "cross-feature-import",
		file: `${ACCOUNT}/ui/account-panel.tsx`,
		message: /move it to `tools\/example\/src\/shared\/build-report\.ts`/,
		apply: (repo) =>
			repo.edit(
				`${ACCOUNT}/ui/account-panel.tsx`,
				prepend('import { buildReport } from "../../inspect/logic/build-report.ts";'),
			),
	},
	{
		name: "a feature importing another feature's index.ts",
		rule: "cross-feature-import",
		file: `${ACCOUNT}/state.ts`,
		apply: (repo) =>
			repo.edit(
				`${ACCOUNT}/state.ts`,
				prepend('import { InspectPanel } from "../inspect/index.ts";'),
			),
	},
	{
		name: "logic importing solid-js",
		rule: "import-not-allowed",
		file: `${INSPECT}/logic/make-signal.ts`,
		message: /logic files may not import `solid-js`/,
		apply: (repo) =>
			repo.write(
				`${INSPECT}/logic/make-signal.ts`,
				'import { createSignal } from "solid-js";\n\nexport function makeSignal() {\n\treturn createSignal(0);\n}\n',
			),
	},
	{
		name: "logic importing the feature's state",
		rule: "import-not-allowed",
		file: `${INSPECT}/logic/read-state.ts`,
		message: /Logic must be pure/,
		apply: (repo) =>
			repo.write(
				`${INSPECT}/logic/read-state.ts`,
				'import { createInspectState } from "../state.ts";\n\nexport const readState = createInspectState;\n',
			),
	},
	{
		name: "a component importing a package outside allowed_packages",
		rule: "import-not-allowed",
		file: `${INSPECT}/ui/inspect-panel.tsx`,
		message: /`lodash` is not in allowed_packages of project `example`/,
		apply: (repo) =>
			repo.edit(`${INSPECT}/ui/inspect-panel.tsx`, prepend('import { chunk } from "lodash";')),
	},
	{
		name: "tool-wide state importing a feature",
		rule: "import-not-allowed",
		file: tool("src/model/document.ts"),
		apply: (repo) =>
			repo.write(
				tool("src/model/document.ts"),
				'import { createInspectState } from "../features/inspect/state.ts";\n\nexport const inspect = createInspectState;\n',
			),
	},
	{
		name: "production code importing the SDK test double",
		rule: "import-not-allowed",
		file: `${INSPECT}/state.ts`,
		apply: (repo) =>
			repo.edit(
				`${INSPECT}/state.ts`,
				prepend('import { createFakePlatform } from "@openware/tool-sdk/testing";'),
			),
	},
	{
		name: "a type-only import from the SDK test double in logic",
		rule: "import-not-allowed",
		file: `${INSPECT}/logic/build-report.ts`,
		apply: (repo) =>
			repo.edit(
				`${INSPECT}/logic/build-report.ts`,
				prepend('import type { FakePlatform } from "@openware/tool-sdk/testing";'),
			),
	},
	{
		name: "a type-only import of a package outside allowed_packages",
		rule: "import-not-allowed",
		file: `${INSPECT}/logic/build-report.ts`,
		apply: (repo) =>
			repo.edit(`${INSPECT}/logic/build-report.ts`, prepend('import type { List } from "lodash";')),
	},
	{
		name: "logic importing a Node built-in",
		rule: "import-not-allowed",
		file: `${INSPECT}/logic/checksum.ts`,
		apply: (repo) =>
			repo.edit(`${INSPECT}/logic/checksum.ts`, prepend('import { readFileSync } from "node:fs";')),
	},
	{
		name: "a worker URL into another feature",
		rule: "cross-feature-import",
		file: `${ACCOUNT}/state.ts`,
		apply: (repo) =>
			repo.edit(
				`${ACCOUNT}/state.ts`,
				(text) =>
					`${text}\nexport const worker = new Worker(new URL("../inspect/state.ts", import.meta.url), { type: "module" });\n`,
			),
	},
	{
		name: "a URL that leaves the tool",
		rule: "import-escapes-tool",
		file: `${ACCOUNT}/state.ts`,
		apply: (repo) =>
			repo.edit(
				`${ACCOUNT}/state.ts`,
				(text) =>
					`${text}\nexport const manifest = new URL("../../../../../package.json", import.meta.url);\n`,
			),
	},
	{
		name: "a worker URL into another feature written as a template",
		rule: "cross-feature-import",
		file: `${ACCOUNT}/state.ts`,
		apply: (repo) =>
			repo.edit(
				`${ACCOUNT}/state.ts`,
				(text) =>
					`${text}\nexport const worker = new Worker(new URL(\`../inspect/state.ts\`, import.meta.url), { type: "module" });\n`,
			),
	},
	urlLeavingTool(
		"a type assertion on import.meta.url",
		'new URL("../../../../../package.json", import.meta.url as string)',
	),
	urlLeavingTool(
		"a non-null assertion on import.meta.url",
		'new URL("../../../../../package.json", import.meta.url!)',
	),
	urlLeavingTool("URL in parentheses", 'new (URL)("../../../../../package.json", import.meta.url)'),
	urlLeavingTool(
		"a type assertion on the path",
		'new URL("../../../../../package.json" as string, import.meta.url)',
	),
	{
		name: "an import that leaves the tool",
		rule: "import-escapes-tool",
		file: `${INSPECT}/logic/checksum.ts`,
		apply: (repo) =>
			repo.edit(
				`${INSPECT}/logic/checksum.ts`,
				prepend('import { connect } from "../../../../../../packages/tool-sdk/src/index.ts";'),
			),
	},
	{
		name: "a crate imported from a component",
		rule: "import-not-allowed",
		file: `${INSPECT}/ui/inspect-panel.tsx`,
		message: /Call the crate from a function in the feature's logic\/ folder/,
		apply: (repo) =>
			repo.edit(
				`${INSPECT}/ui/inspect-panel.tsx`,
				prepend('import { adler32 } from "@crates/example-core";'),
			),
	},
	{
		name: "a crate that does not exist",
		rule: "import-unresolved",
		file: `${INSPECT}/logic/checksum.ts`,
		apply: (repo) =>
			repo.edit(`${INSPECT}/logic/checksum.ts`, (text) =>
				text.replace("@crates/example-core", "@crates/missing-core"),
			),
	},
	{
		name: "a relative import of a missing file",
		rule: "import-unresolved",
		file: `${INSPECT}/logic/build-report.ts`,
		apply: (repo) =>
			repo.edit(`${INSPECT}/logic/build-report.ts`, prepend('import { pad } from "./pad.ts";')),
	},
	{
		name: "a bench flow importing solid-js",
		rule: "import-not-allowed",
		file: tool("bench/inspect.spec.ts"),
		message: /bench-flow files may not import `solid-js`/,
		apply: (repo) =>
			repo.write(
				tool("bench/inspect.spec.ts"),
				'import { createSignal } from "solid-js";\nimport { test } from "@openware/e2e";\n\ntest("x", () => {\n\tcreateSignal(0);\n});\n',
			),
	},
];

const SHARED: MisplacedChange[] = [
	{
		name: "a shared export used by one feature",
		rule: "shared-min-features",
		file: tool("src/shared/clamp.ts"),
		message:
			/only imported by feature `inspect`.*`tools\/example\/src\/features\/inspect\/logic\/clamp\.ts`/,
		apply: (repo) => {
			repo.write(
				tool("src/shared/clamp.ts"),
				"export function clamp(value: number, max: number): number {\n\treturn Math.min(value, max);\n}\n",
			);
			repo.edit(
				`${INSPECT}/logic/build-report.ts`,
				prepend('import { clamp } from "../../../shared/clamp.ts";'),
			);
		},
	},
	{
		name: "a shared component used by one feature",
		rule: "shared-min-features",
		file: tool("src/shared/ui/file-badge.tsx"),
		message: /`tools\/example\/src\/features\/inspect\/ui\/file-badge\.tsx`/,
		apply: (repo) => {
			repo.write(
				tool("src/shared/ui/file-badge.tsx"),
				"export function FileBadge() {\n\treturn <span>file</span>;\n}\n",
			);
			repo.edit(
				`${INSPECT}/ui/inspect-panel.tsx`,
				prepend('import { FileBadge } from "../../../shared/ui/file-badge.tsx";'),
			);
		},
	},
	{
		name: "a shared component only the frame uses",
		rule: "shared-min-features",
		file: tool("src/shared/ui/file-badge.tsx"),
		message: /only used by `tools\/example\/src\/app\/`/,
		apply: (repo) => {
			repo.write(
				tool("src/shared/ui/file-badge.tsx"),
				"export function FileBadge() {\n\treturn <span>file</span>;\n}\n",
			);
			repo.write(
				tool("src/app/frame.tsx"),
				'import { FileBadge } from "../shared/ui/file-badge.tsx";\n\nexport function Frame() {\n\treturn <FileBadge />;\n}\n',
			);
		},
	},
	{
		name: "a shared export no feature uses",
		rule: "shared-min-features",
		file: tool("src/shared/round-size.ts"),
		message: /not imported by any feature/,
		apply: (repo) =>
			repo.write(
				tool("src/shared/round-size.ts"),
				"export function roundSize(size: number): number {\n\treturn Math.round(size);\n}\n",
			),
	},
	{
		name: "a shared export used only by its own test",
		rule: "shared-min-features",
		file: tool("src/shared/round-size.ts"),
		apply: (repo) => {
			repo.write(tool("src/shared/round-size.ts"), "export function roundSize() {}\n");
			repo.write(
				tool("src/shared/round-size.test.ts"),
				'import { roundSize } from "./round-size.ts";\n\nroundSize();\n',
			);
		},
	},
	{
		name: "a shared file with two exports",
		rule: "exports-one",
		file: tool("src/shared/format-bytes.ts"),
		message: /shared\/format-kilobytes\.ts/,
		apply: (repo) =>
			repo.edit(
				tool("src/shared/format-bytes.ts"),
				(text) =>
					`${text}\nexport function formatKilobytes(bytes: number): string {\n\treturn formatBytes(bytes);\n}\n`,
			),
	},
];

afterAll(cleanupRepos);

describe.each([
	["layout", LAYOUT],
	["exports", EXPORTS],
	["imports", IMPORTS],
	["shared", SHARED],
])("rejects misplaced changes: %s", (_group, changes) => {
	it.each(changes.map((change) => [change.name, change] as const))("%s", (_name, change) => {
		expect(findingsAfter(change)).toContainEqual(expected(change));
	});
});

describe("symbolic links", () => {
	it.skipIf(process.platform === "win32")("rejects a link, whatever its name", () => {
		const repo = exampleRepo();
		const module = `${CRATE}/src/extra.rs`;
		const folder = `${INSPECT}/assets`;
		symlinkSync("adler32.rs", join(repo.root, module));
		symlinkSync("../../../../..", join(repo.root, folder));
		const unknown = repo.findings().filter((item) => item.rule === "unknown-file");
		expect(unknown).toEqual([
			expect.objectContaining({ file: module, message: expect.stringMatching(/symbolic link/) }),
			expect.objectContaining({ file: folder, message: expect.stringMatching(/symbolic link/) }),
		]);
		expect(repo.security()).toEqual([]);
	});
});
