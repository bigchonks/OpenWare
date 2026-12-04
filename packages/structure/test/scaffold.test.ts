import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cargoBinary } from "../src/external.ts";
import {
	newComponent,
	newCrate,
	newFeature,
	newLogic,
	newTool,
	ScaffoldError,
} from "../src/scaffold/scaffold.ts";
import { checkSecurity } from "../src/security/index.ts";
import { cleanupRepos, exampleRepo, REPO, type Repo, tool } from "./helpers.ts";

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
			/openware new feature example merge/,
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
		[
			"a tool argument that is a path",
			(root: string) => newFeature(root, "../tools/example", "merge"),
			/tool name must be kebab-case/,
		],
		[
			"a component name whose file name leads to another export",
			(root: string) => newComponent(root, "example", "inspect", "PDFViewer"),
			/pdfviewer would have to export Pdfviewer\. Give the name in kebab-case, like pdf-viewer, which exports PdfViewer\./,
		],
		[
			"a logic name whose file name leads to another export",
			(root: string) => newLogic(root, "example", "inspect", "parseURL"),
			/like parse-url, which exports parseUrl\./,
		],
		[
			"a logic name that is a reserved word",
			(root: string) => newLogic(root, "example", "inspect", "delete"),
			/reserved word/,
		],
		[
			"a logic name its test imports from vitest",
			(root: string) => newLogic(root, "example", "inspect", "describe"),
			/"describe" is a name the function's test imports from vitest/,
		],
	])("refuses %s", (_name, run, message) => {
		const repo = exampleRepo();
		expect(() => run(repo.root)).toThrow(ScaffoldError);
		expect(() => run(repo.root)).toThrow(message);
	});

	it("names a feature's panel so that its file leads back to the export", () => {
		const repo = exampleRepo();
		expect(newFeature(repo.root, "example", "n-up")).toEqual([
			tool("src/features/n-up/index.ts"),
			tool("src/features/n-up/ui/n-up-panel.tsx"),
			tool("src/features/n-up/ui/n-up-panel.test.tsx"),
		]);
		expect(repo.read(tool("src/features/n-up/ui/n-up-panel.tsx"))).toContain(
			'export function NUpPanel() {\n\treturn (\n\t\t<section class="n-up-panel"',
		);
		expect(repo.read(tool("src/features/n-up/ui/n-up-panel.test.tsx"))).toContain(
			'import { NUpPanel } from "./n-up-panel.tsx";',
		);
		newComponent(repo.root, "example", "n-up", "n-up-view");
		expect(repo.read(tool("src/features/n-up/ui/n-up-view.tsx"))).toContain("function NUpView(");
		expect(repo.findings()).toEqual([]);
	});

	it.each([
		["feature", (root: string) => newFeature(root, "audio-editor-native", "mixer")],
		["logic", (root: string) => newLogic(root, "audio-editor-native", "mixer", "gain")],
		["component", (root: string) => newComponent(root, "audio-editor-native", "mixer", "Fader")],
		["crate", (root: string) => newCrate(root, "audio-editor-native", "mixer-core")],
	])("refuses a %s in a native tool", (_name, run) => {
		const repo = exampleRepo();
		repo.write(
			"tools/audio-editor-native/tool.yaml",
			"id: audio-editor-native\nname: Audio Editor\ncapabilities: [ui.theme]\n",
		);
		repo.write("tools/audio-editor-native/src/features/mixer/index.ts", "");
		expect(() => run(repo.root)).toThrow(ScaffoldError);
		expect(() => run(repo.root)).toThrow(/audio-editor-native is a native tool/);
	});

	it("refuses a crate name another tool's crate has", () => {
		const repo = exampleRepo();
		repo.write("tools/other/tool.yaml", "id: other\nname: Other\ncapabilities: [ui.theme]\n");
		repo.write("tools/other/crates/core/Cargo.toml", '[package]\nname = "pdf-core"\n');
		expect(() => newCrate(repo.root, "example", "pdf-core")).toThrow(ScaffoldError);
		expect(() => newCrate(repo.root, "example", "pdf-core")).toThrow(
			/pdf-core is already used by tools\/other\/crates\/core/,
		);
		expect(existsSync(join(repo.root, tool("crates/pdf-core")))).toBe(false);
	});
});

function addProject(repo: Repo, id: string): void {
	repo.edit(
		"product/projects.yaml",
		(text) =>
			`${text}\n  - id: ${id}\n    paths: [tools/${id}/**]\n    emission_share: 0\n    allowed_capabilities: [ui.theme]\n    allowed_packages: []\n`,
	);
}

describe("scaffolding a tool", () => {
	it("creates the owner files of a tool that pass every check", () => {
		const repo = exampleRepo();
		expect(newTool(repo.root, "image-kit", "Image Kit")).toEqual(
			[
				"tool.yaml",
				"package.json",
				"tsconfig.json",
				"vite.config.ts",
				"index.html",
				"src/main.tsx",
				"src/main.css",
				"src/text.ts",
				"locales/en.json",
			].map((file) => `tools/image-kit/${file}`),
		);
		addProject(repo, "image-kit");
		expect(repo.findings()).toEqual([]);
		expect(checkSecurity(repo.root).findings).toEqual([]);
		expect(repo.read("tools/image-kit/tool.yaml")).toBe(
			"id: image-kit\nname: Image Kit\ncapabilities: [ui.theme]\n",
		);
		expect(JSON.parse(repo.read("tools/image-kit/package.json")).name).toBe("@tools/image-kit");
		expect(repo.read("tools/image-kit/index.html")).toContain("<title>Image Kit</title>");
		expect(repo.read("tools/image-kit/index.html")).toContain(
			'<meta name="color-scheme" content="dark light" />',
		);
		expect(repo.read("tools/image-kit/src/main.tsx")).toContain('<h1>{t("tool.name")}</h1>');
		expect(JSON.parse(repo.read("tools/image-kit/locales/en.json"))).toEqual({
			"tool.name": "Image Kit",
		});
	});

	it("starts the tool with a short stylesheet that adds to Openware stylesheet", () => {
		const repo = exampleRepo();
		newTool(repo.root, "image-kit", "Image Kit");
		addProject(repo, "image-kit");
		const css = repo.read("tools/image-kit/src/main.css");
		expect(css.split("\n").length).toBeLessThan(40);
		expect(css).toContain("main > h1 {");
		expect(css).toContain("var(--openware-surface)");
		expect(css).not.toContain("button {");
		repo.edit("tools/image-kit/src/main.css", (text) =>
			text.replace("var(--openware-surface)", "#1b1b1b"),
		);
		expect(repo.findings()).toEqual([
			expect.objectContaining({
				rule: "style-color-literal",
				file: "tools/image-kit/src/main.css",
			}),
		]);
	});

	it("keeps the shape of the example tool's package.json and tsconfig.json", () => {
		const repo = exampleRepo();
		newTool(repo.root, "image-kit", "Image Kit");
		const shape = (path: string) => {
			const { name: _name, scripts, ...rest } = JSON.parse(repo.read(path));
			return { ...rest, scripts: Object.keys(scripts) };
		};
		expect(shape("tools/image-kit/package.json")).toEqual(shape(tool("package.json")));
		expect(repo.read("tools/image-kit/tsconfig.json")).toBe(repo.read(tool("tsconfig.json")));
	});

	it.each([
		["an existing directory", "example", "Example", /tools\/example already exists/],
		["an id that is not kebab-case", "ImageKit", "Image Kit", /kebab-case/],
		["a name with markup", "image-kit", "<b>Kit</b>", /tool name/],
		["an empty name", "image-kit", "", /tool name/],
	])("refuses %s", (_name, id, name, message) => {
		const repo = exampleRepo();
		expect(() => newTool(repo.root, id, name)).toThrow(message);
	});
});

describe("Openware CLI", { timeout: 60_000 }, () => {
	const openware = (cwd: string, ...args: string[]) =>
		spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });

	it("scaffolds from the command line and checks the result", () => {
		const repo = exampleRepo();
		const feature = openware(repo.root, "new", "feature", "example", "merge-pages");
		expect(feature.status).toBe(0);
		expect(feature.stdout).toContain(
			"Next: place the feature's parts in the tool's frame in src/app/",
		);
		expect(feature.stdout).not.toContain("panel in src/main.tsx");
		expect(
			openware(join(repo.root, "tools"), "new", "logic", "example", "merge-pages", "parseRange")
				.status,
		).toBe(0);
		const result = openware(repo.root, "check");
		expect(result.stdout).toMatch(/^Structure check passed: \d+ files, no problems\./);
		expect(result.status).toBe(0);
	});

	it("exits 1 with readable and JSON findings", () => {
		const repo = exampleRepo();
		repo.write(tool("src/utils/helpers.ts"), "export function helper() {}\n");
		const text = openware(repo.root, "check");
		expect(text.status).toBe(1);
		expect(text.stdout).toContain("tools/example/src/utils/helpers.ts  [unknown-file]");
		expect(text.stdout).toContain("1 problem in 1 file.");
		const json = openware(repo.root, "check", "--json");
		expect(json.status).toBe(1);
		expect(JSON.parse(json.stdout).findings[0]).toMatchObject({ rule: "unknown-file" });
	});

	it("only reports the paths it is given", () => {
		const repo = exampleRepo();
		repo.write(tool("src/utils/helpers.ts"), "export function helper() {}\n");
		expect(openware(repo.root, "check", "tools/example/src/features").status).toBe(0);
		expect(openware(repo.root, "check", "tools/example/src/utils").status).toBe(1);
	});

	it("scaffolds a tool without touching projects.yaml", () => {
		const repo = exampleRepo();
		const projects = readFileSync(join(repo.root, "product/projects.yaml"), "utf8");
		const result = openware(repo.root, "new", "tool", "image-kit", "Image Kit");
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("tools/image-kit/tool.yaml");
		expect(result.stdout).toMatch(/Next: add the project .* to product\/projects\.yaml/);
		expect(repo.read("product/projects.yaml")).toBe(projects);
		expect(openware(repo.root, "new", "tool", "image-kit", "Image Kit").status).toBe(2);
	});

	it("says how a new crate reaches Cargo.lock", () => {
		const repo = exampleRepo();
		const result = openware(repo.root, "new", "crate", "example", "pdf-core");
		expect(result.status).toBe(0);
		expect(result.stdout).toContain("Next: run cargo check --offline -p pdf-core");
		const refused = openware(repo.root, "new", "crate", "../tools/example", "page-core");
		expect(refused.status).toBe(2);
		expect(refused.stderr).toContain("kebab-case");
	});

	it("exits 2 on usage errors", () => {
		const repo = exampleRepo();
		expect(openware(repo.root, "new", "logic", "example").status).toBe(2);
		expect(openware(repo.root, "unknown").status).toBe(2);
		expect(openware(repo.root, "check", "--wrong").status).toBe(2);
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
		expect(repo.read("Cargo.lock")).not.toContain('name = "pdf-core"');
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
		expect(repo.read("Cargo.lock")).toContain('name = "pdf-core"');
	});
});
