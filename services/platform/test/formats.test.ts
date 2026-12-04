import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { RESERVED_TOOL_IDS } from "@openware/structure/manifests";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { buildId } from "../src/build-id.ts";
import { parseEnvironments, toolForOrigin } from "../src/environments.ts";
import { LocalSource } from "../src/local/local-source.ts";
import { buildMemory, localBuilds } from "../src/local/working-tree.ts";
import { OPENWARE_APP_ID, releaseStamp, releaseTime, toolListProblems } from "../src/release.ts";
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

	// tool.schema.json and release.schema.json count code points, and so does Python's len().
	it("count the length of text in characters, not in UTF-16 units", () => {
		const emoji = "\u{1F600}";
		expect(emoji).toHaveLength(2);
		expect(problems({ name: emoji.repeat(60), description: emoji.repeat(300) })).toEqual([]);
		expect(problems({ name: emoji.repeat(61) })).toEqual(["demo: name is invalid"]);
		expect(problems({ description: emoji.repeat(301) })).toEqual(["demo: description is invalid"]);
		expect(problems({ changes: [{ ...changes, added: [emoji.repeat(300)] }] })).toEqual([]);
		expect(problems({ changes: [{ ...changes, fixed: [emoji.repeat(301)] }] })).toEqual([
			"demo: changes are invalid",
		]);
		expect(problems({ description: "x".repeat(10_000_000) })).toEqual([
			"demo: description is invalid",
		]);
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

	it("may name the file name extensions the tool opens", () => {
		expect(problems({ opens: [".wav"] })).toEqual([]);
		expect(problems({ opens: [".wav", ".mp3", ".7z"], version: "0.1.47" })).toEqual([]);
		const most = Array.from({ length: 100 }, (_, index) => `.e${index}`);
		expect(problems({ opens: most })).toEqual([]);
		for (const opens of [
			[],
			[".wav", ".wav"],
			["wav"],
			[".WAV"],
			["audio/*"],
			["."],
			[".abcdefghijk"],
			[".wav", 5],
			[...most, ".more"],
			".wav",
			null,
		])
			expect(problems({ opens })).toEqual(["demo: opens is invalid"]);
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
		const root = mkdtempSync(join(tmpdir(), "openware-tree-"));
		onTestFinished(() => rmSync(root, { recursive: true, force: true }));
		cpSync(join(REPO, "schemas"), join(root, "schemas"), { recursive: true });
		mkdirSync(join(root, "product"));
		mkdirSync(join(root, "tools/demo/dist"), { recursive: true });
		writeFileSync(
			join(root, "product/projects.yaml"),
			"projects:\n  - id: demo\n    paths: [tools/demo/**]\n    emission_share: 1\n" +
				"    allowed_capabilities: []\n    allowed_packages: []\n",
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

	it("add the Openware app once it is packaged, under the id no tool may take", async () => {
		const root = tree({ "index.html": "<!doctype html>" });
		const ids = async () => (await localBuilds(root, false)).map((build) => build.tool.id);
		expect(await ids()).toEqual(["demo"]);
		const dist = join(root, "apps/desktop/dist");
		mkdirSync(dist, { recursive: true });
		writeFileSync(join(dist, "openware-windows-x86_64.exe"), "app");
		expect(await ids()).toEqual(["demo"]);
		const download = {
			os: "windows",
			arch: "x86_64",
			file: "openware-windows-x86_64.exe",
			size: 3,
			sha256: "d".repeat(64),
			signature: "e".repeat(128),
		};
		writeFileSync(join(dist, "downloads.json"), JSON.stringify([download]));
		writeFileSync(join(dist, "version.txt"), "0.1.3\n");
		const [, openware] = await localBuilds(root, false);
		expect(openware?.tool).toMatchObject({
			id: OPENWARE_APP_ID,
			name: "Openware",
			project: "openware",
			capabilities: [],
			telemetry_events: [],
			version: "0.1.3",
			downloads: [download],
		});
		expect(toolListProblems([openware?.tool])).toEqual([]);
		expect(RESERVED_TOOL_IDS).toContain(OPENWARE_APP_ID);
	});

	it("mark a browser build that packaging gave downloads as a browser tool with a desktop version", async () => {
		const download = {
			os: "windows",
			arch: "x86_64",
			file: "demo-windows-x86_64.exe",
			size: 3,
			sha256: "d".repeat(64),
			signature: "e".repeat(128),
		};
		const files = {
			"demo-windows-x86_64.exe": "app",
			"downloads.json": JSON.stringify([download]),
			"version.txt": "0.1.9\n",
		};
		const [wrapped] = await localBuilds(tree({ "index.html": "<!doctype html>", ...files }), false);
		expect(wrapped?.tool).toMatchObject({ browser: true, version: "0.1.9", downloads: [download] });
		expect(toolListProblems([wrapped?.tool])).toEqual([]);
		const [desktop] = await localBuilds(tree(files), false);
		expect(desktop?.tool).not.toHaveProperty("browser");
		expect(toolListProblems([{ ...desktop?.tool, browser: false }])).toEqual([
			"demo: browser is invalid",
		]);
		const { downloads: _, ...plain } = wrapped?.tool ?? {};
		expect(toolListProblems([plain])).toEqual(["demo: browser needs downloads"]);
	});

	it("carry the file name extensions the manifest says the tool opens", async () => {
		const root = tree({ "index.html": "<!doctype html>" });
		expect((await localBuilds(root, false))[0]?.tool).not.toHaveProperty("opens");
		writeFileSync(
			join(root, "tools/demo/tool.yaml"),
			'id: demo\nname: Demo\ncapabilities: []\nopens: [".wav", ".mp3"]\n',
		);
		const [build] = await localBuilds(root, false);
		expect(build?.tool.opens).toEqual([".wav", ".mp3"]);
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

	it.each([
		["is not JSON", "{"],
		["is not a list", '{"os":"windows"}'],
	])("leave out a desktop tool whose downloads.json %s, and say so", async (_, text) => {
		const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
		onTestFinished(() => warned.mockRestore());
		const root = tree({ "demo-windows-x86_64.exe": "app", "downloads.json": text });
		expect(await localBuilds(root, false)).toEqual([]);
		expect(warned).toHaveBeenCalledWith("demo is left out: its downloads.json is not a JSON list");

		const memory = buildMemory();
		await localBuilds(root, false, memory);
		await localBuilds(root, false, memory);
		expect(warned).toHaveBeenCalledTimes(2);
	});

	it("hash a build again only when its files changed, for a server that keeps what it read", async () => {
		const root = tree({ "index.html": "<!doctype html>", "app.js": "one" });
		const dist = join(root, "tools/demo/dist");
		const memory = buildMemory();
		const idOf = async (kept?: typeof memory) =>
			(await localBuilds(root, false, kept))[0]?.tool.build;
		const first = await idOf(memory);
		expect(first).toBe(await idOf());

		// An id that was kept is not worked out again while the files look the same.
		memory.ids.set(dist, { listing: memory.ids.get(dist)?.listing ?? "", build: "kept" });
		expect(await idOf(memory)).toBe("kept");

		writeFileSync(join(dist, "app.js"), "three");
		const changed = await idOf(memory);
		expect(changed).not.toBe(first);
		expect(changed).toBe(await idOf());

		writeFileSync(join(dist, "more.js"), "");
		expect(await idOf(memory)).toBe(await idOf());
		rmSync(join(dist, "more.js"));
		expect(await idOf(memory)).toBe(changed);
	});

	it("are served whole or in part by the local server, which opens nothing outside a build", async () => {
		const source = new LocalSource(tree({ "index.html": "<!doctype html>" }), false);
		await source.refresh();
		const build = (await source.current())?.tools[0]?.build ?? "";
		const part = await source.buildFile("demo", build, "index.html", { offset: 2, length: 7 });
		expect(new TextDecoder().decode(part?.body as Uint8Array)).toBe("doctype");
		expect(part?.size).toBe(15);
		expect((await source.buildFile("demo", build, "index.html"))?.size).toBe(15);
		expect(await source.buildFileSize("demo", build, "index.html")).toBe(15);
		expect(await source.buildFileSize("demo", build, "gone.html")).toBeNull();
		expect(await source.buildFileSize("demo", build, "../tool.yaml")).toBeNull();
		expect(await source.buildFileSize("demo", "0".repeat(32), "index.html")).toBeNull();
	});
});

describe("release ids", () => {
	it("start with the time they were made, which can be read back", () => {
		const made = new Date("2026-11-05T08:09:10.987Z");
		expect(releaseStamp(made)).toBe("20261105T080910Z");
		expect(releaseTime("20261105T080910Z-0123abcd")).toEqual(new Date("2026-11-05T08:09:10Z"));
		for (const id of ["", "current", "20261105T080910Z", "20269999T999999Z-0123abcd"])
			expect(releaseTime(id), id).toBeNull();
	});
});
