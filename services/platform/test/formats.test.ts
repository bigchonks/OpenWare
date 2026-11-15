import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { buildId } from "../src/build-id.ts";
import { parseEnvironments, toolForOrigin } from "../src/environments.ts";
import { localBuilds } from "../src/local/working-tree.ts";
import { toolListProblems } from "../src/release.ts";
import { toolEntry } from "../src/testing.ts";

describe("build ids", () => {
	// The same vector is checked by subnet/releaser/tests/test_build_id.py.
	it("match the shared test vector", async () => {
		const digests = [
			{ path: "index.html", sha256: "a".repeat(64), size: 1 },
			{ path: "assets/app.js", sha256: "b".repeat(64), size: 1 },
		];
		expect(await buildId(digests)).toBe("e38c323ba2dc223b98864aac117bf9ec");
	});
});

describe("environments", () => {
	it("parse the wrangler settings and map tool origins", () => {
		const wrangler = readFileSync(resolve(import.meta.dirname, "../wrangler.tools.jsonc"), "utf8");
		const settings = JSON.parse(wrangler.replace(/^\s*\/\/.*$/gm, "")).vars.ENVIRONMENTS;
		const configs = parseEnvironments(settings);
		expect(configs.map((config) => config.name)).toEqual(["production", "staging"]);
		const found = toolForOrigin(
			configs,
			new URL("http://pdf-toolkit.staging-tools.localhost:4174/x"),
		);
		expect(found?.config.name).toBe("staging");
		expect(found?.tool).toBe("pdf-toolkit");
		expect(() =>
			parseEnvironments([{ name: "dev", shell_origin: "x", tools_origin: "y" }]),
		).toThrow();
	});
});

describe("release entries", () => {
	const BUILD = "a".repeat(32);
	const download = {
		os: "windows",
		arch: "x86_64",
		file: "demo-windows-x86_64.exe",
		size: 9,
		sha256: "b".repeat(64),
	};
	const changes = { version: "0.1.47", date: "2026-11-14T18:35:20+00:00", added: ["A"], fixed: [] };
	const problems = (extra: Record<string, unknown>) =>
		toolListProblems([{ ...toolEntry("demo", BUILD), ...extra }]);

	it("may carry a version, its changes and signed downloads", () => {
		expect(problems({})).toEqual([]);
		expect(problems({ version: "0.1.47" })).toEqual([]);
		expect(problems({ version: "12.0.999999", changes: [] })).toEqual([]);
		expect(
			problems({
				version: "0.1.47",
				changes: [changes, { ...changes, version: "0.1.46", date: "2026-11-13T08:00:00.000Z" }],
				downloads: [{ ...download, signature: "c".repeat(128) }],
			}),
		).toEqual([]);
		expect(problems({ downloads: [download] })).toEqual([]);
	});

	it.each(["1.2", "1.2.3-dev", "v1.2.3", "1.2.3.4", "1.2.1234567", "", 47, null])(
		"refuse the version %j",
		(version) => {
			expect(problems({ version })).toEqual(["demo: version is invalid"]);
		},
	);

	it.each([
		["not a list", changes],
		["an unknown field", [{ ...changes, note: "x" }]],
		["a missing field", [{ version: "0.1.47", date: changes.date, added: [] }]],
		["a version that is not one", [{ ...changes, version: "next" }]],
		["a date that is not one", [{ ...changes, date: "yesterday" }]],
		["a date without a time", [{ ...changes, date: "2026-11-14" }]],
		["an impossible date", [{ ...changes, date: "2026-13-45T00:00:00Z" }]],
		["an empty item", [{ ...changes, added: [""] }]],
		["an item that is not text", [{ ...changes, fixed: [3] }]],
		["an item over 300 characters", [{ ...changes, added: ["x".repeat(301)] }]],
		["more than 50 items", [{ ...changes, fixed: Array(51).fill("x") }]],
		["a version listed twice", [changes, changes]],
		[
			"more than 20 versions",
			Array.from({ length: 21 }, (_, index) => ({ ...changes, version: `0.1.${index}` })),
		],
	])("refuse changes with %s", (_, value) => {
		expect(problems({ changes: value })).toEqual(["demo: changes are invalid"]);
	});

	it("accept changes at their limits", () => {
		const full = Array.from({ length: 20 }, (_, index) => ({
			...changes,
			version: `0.1.${index}`,
			added: Array(50).fill("x".repeat(300)),
		}));
		expect(problems({ changes: full })).toEqual([]);
	});

	it("refuse a signature that is not one, or one without a version", () => {
		for (const signature of ["c".repeat(127), "C".repeat(128), 5, null])
			expect(problems({ version: "0.1.47", downloads: [{ ...download, signature }] })).toEqual([
				"demo: downloads are invalid",
			]);
		expect(problems({ downloads: [{ ...download, signature: "c".repeat(128) }] })).toEqual([
			"demo: a signed download needs a version",
		]);
	});

	it("still refuse unknown fields", () => {
		expect(problems({ notes: "x" })).toEqual(["demo: unexpected or missing fields"]);
		expect(problems({ version: "0.1.47", downloads: [{ ...download, url: "x" }] })).toEqual([
			"demo: downloads are invalid",
		]);
	});
});

describe("working-tree builds", () => {
	const REPO = resolve(import.meta.dirname, "../../..");

	/** A repository with one built tool, `demo`, whose build holds `files`. */
	function tree(files: Record<string, string>): string {
		const root = mkdtempSync(join(tmpdir(), "suite-tree-"));
		onTestFinished(() => rmSync(root, { recursive: true, force: true }));
		cpSync(join(REPO, "schemas"), join(root, "schemas"), { recursive: true });
		mkdirSync(join(root, "product"));
		mkdirSync(join(root, "tools/demo/dist"), { recursive: true });
		writeFileSync(
			join(root, "product/projects.yaml"),
			"projects:\n  - id: demo\n    paths: [tools/demo/**]\n    emission_share: 1\n" +
				"    allowed_capabilities: []\n    allowed_packages: []\n    bundle_budget_kb: 100\n",
		);
		writeFileSync(join(root, "tools/demo/tool.yaml"), "id: demo\nname: Demo\ncapabilities: []\n");
		for (const [path, text] of Object.entries(files))
			writeFileSync(join(root, "tools/demo/dist", path), text);
		return root;
	}

	it("take the version from version.txt and signatures from downloads.json", async () => {
		const signed = {
			os: "windows",
			arch: "x86_64",
			file: "demo-windows-x86_64.exe",
			size: 3,
			sha256: "d".repeat(64),
			signature: "e".repeat(128),
		};
		const [build] = await localBuilds(
			tree({
				"demo-windows-x86_64.exe": "app",
				"downloads.json": JSON.stringify([signed]),
				"version.txt": "0.1.47\n",
			}),
			false,
		);
		expect(build?.tool.version).toBe("0.1.47");
		expect(build?.tool.downloads).toEqual([signed]);
		expect(toolListProblems([build?.tool])).toEqual([]);
	});

	it("leave the version out without version.txt, or when it holds no version", async () => {
		const [plain] = await localBuilds(tree({ "index.html": "<!doctype html>" }), false);
		expect(plain?.tool).not.toHaveProperty("version");
		expect(plain?.tool).not.toHaveProperty("downloads");
		const [dev] = await localBuilds(
			tree({ "index.html": "<!doctype html>", "version.txt": "0.1.0-dev\n" }),
			false,
		);
		expect(dev?.tool).not.toHaveProperty("version");
	});
});
