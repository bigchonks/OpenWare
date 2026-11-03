import { spawnSync } from "node:child_process";
import { cpSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cargoBinary } from "../src/external.ts";
import {
	newComponent,
	newCrate,
	newFeature,
	newLogic,
	ScaffoldError,
} from "../src/scaffold/scaffold.ts";
import { cleanupRepos, exampleRepo, REPO, tool } from "./helpers.ts";

const CLI = join(import.meta.dirname, "../src/cli.ts");
const FEATURE = tool("src/features/merge-pages");

afterAll(cleanupRepos);

function scaffoldEverything(root: string): string[] {
	return [
		...newFeature(root, "example", "merge-pages"),
		...newLogic(root, "example", "merge-pages", "parseRange"),
		...newComponent(root, "example", "merge-pages", "PageList"),
		...newCrate(root, "example", "pdf-core"),
	];
}

describe("scaffolding", () => {
	it("creates files that pass the structure check", () => {
		const repo = exampleRepo();
		expect(scaffoldEverything(repo.root)).toEqual([
			`${FEATURE}/index.ts`,
			`${FEATURE}/ui/merge-pages-panel.tsx`,
			`${FEATURE}/ui/merge-pages-panel.test.tsx`,
			`${FEATURE}/logic/parse-range.ts`,
			`${FEATURE}/logic/parse-range.test.ts`,
			`${FEATURE}/ui/page-list.tsx`,
			`${FEATURE}/ui/page-list.test.tsx`,
			tool("crates/pdf-core/Cargo.toml"),
			tool("crates/pdf-core/src/lib.rs"),
		]);
		expect(repo.findings()).toEqual([]);
		expect(repo.read(`${FEATURE}/index.ts`)).toBe(
			'export { MergePagesPanel } from "./ui/merge-pages-panel.tsx";\n',
		);
	});

	it("accepts kebab-case names for logic and components", () => {
		const repo = exampleRepo();
		newFeature(repo.root, "example", "split");
		newLogic(repo.root, "example", "split", "page-ranges");
		newComponent(repo.root, "example", "split", "range-picker");
		expect(repo.read(tool("src/features/split/logic/page-ranges.ts"))).toContain(
			"function pageRanges(",
		);
		expect(repo.read(tool("src/features/split/ui/range-picker.tsx"))).toContain(
			"function RangePicker(",
		);
		expect(repo.findings()).toEqual([]);
	});

	it.each([
		["an unknown tool", (root: string) => newFeature(root, "missing", "merge"), /no tool missing/],
		[
			"a feature name that is not kebab-case",
			(root: string) => newFeature(root, "example", "Merge"),
			/kebab-case/,
		],
		[
			"an existing feature",
			(root: string) => newFeature(root, "example", "inspect"),
			/already exists/,
		],
		[
			"logic for a missing feature",
			(root: string) => newLogic(root, "example", "merge", "x"),
			/suite new feature example merge/,
		],
		[
			"a logic name that is not camelCase",
			(root: string) => newLogic(root, "example", "inspect", "Parse"),
			/camelCase/,
		],
		[
			"a component name that is not PascalCase",
			(root: string) => newComponent(root, "example", "inspect", "page_list"),
			/PascalCase/,
		],
		[
			"an existing file",
			(root: string) => newLogic(root, "example", "inspect", "checksum"),
			/Already exists: .*checksum\.ts/,
		],
		[
			"an existing crate",
			(root: string) => newCrate(root, "example", "example-core"),
			/already exists/,
		],
	])("refuses %s", (_name, run, message) => {
		const repo = exampleRepo();
		expect(() => run(repo.root)).toThrow(ScaffoldError);
		expect(() => run(repo.root)).toThrow(message);
	});
});

describe("the suite CLI", { timeout: 60_000 }, () => {
	const suite = (cwd: string, ...args: string[]) =>
		spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });

	it("scaffolds from the command line and checks the result", () => {
		const repo = exampleRepo();
		expect(suite(repo.root, "new", "feature", "example", "merge-pages").status).toBe(0);
		expect(
			suite(join(repo.root, "tools"), "new", "logic", "example", "merge-pages", "parseRange")
				.status,
		).toBe(0);
		const result = suite(repo.root, "check");
		expect(result.stdout).toMatch(/^Structure check passed: \d+ files, no problems\./);
		expect(result.status).toBe(0);
	});

	it("exits 1 with readable and JSON findings", () => {
		const repo = exampleRepo();
		repo.write(tool("src/utils/helpers.ts"), "export function helper() {}\n");
		const text = suite(repo.root, "check");
		expect(text.status).toBe(1);
		expect(text.stdout).toContain("tools/example/src/utils/helpers.ts  [unknown-file]");
		expect(text.stdout).toContain("1 problem in 1 file.");
		const json = suite(repo.root, "check", "--json");
		expect(json.status).toBe(1);
		expect(JSON.parse(json.stdout).findings[0]).toMatchObject({ rule: "unknown-file" });
	});

	it("only reports the paths it is given", () => {
		const repo = exampleRepo();
		repo.write(tool("src/utils/helpers.ts"), "export function helper() {}\n");
		expect(suite(repo.root, "check", "tools/example/src/features").status).toBe(0);
		expect(suite(repo.root, "check", "tools/example/src/utils").status).toBe(1);
	});

	it("exits 2 on usage errors", () => {
		const repo = exampleRepo();
		expect(suite(repo.root, "new", "logic", "example").status).toBe(2);
		expect(suite(repo.root, "unknown").status).toBe(2);
		expect(suite(repo.root, "check", "--wrong").status).toBe(2);
	});
});

const cargo = cargoBinary();
const hasCargo = spawnSync(cargo, ["--version"]).status === 0;

describe.skipIf(!hasCargo)("a scaffolded crate", () => {
	it("compiles in the Cargo workspace", { timeout: 600_000 }, () => {
		const repo = exampleRepo();
		for (const file of [
			"Cargo.toml",
			"Cargo.lock",
			"rust-toolchain.toml",
			"clippy.toml",
			".cargo/config.toml",
		]) {
			cpSync(join(REPO, file), join(repo.root, file));
		}
		symlinkSync(join(REPO, "vendor"), join(repo.root, "vendor"));
		newCrate(repo.root, "example", "pdf-core");
		const result = spawnSync(
			cargo,
			["clippy", "--offline", "-p", "pdf-core", "--", "-D", "warnings"],
			{
				cwd: repo.root,
				encoding: "utf8",
				env: { ...process.env, CARGO_TARGET_DIR: join(REPO, "target/structure-tests") },
			},
		);
		expect(result.stderr).toContain("Checking pdf-core");
		expect(result.status).toBe(0);
	});
});
