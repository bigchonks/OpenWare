#!/usr/bin/env node
import { existsSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadRegistry } from "@openware/structure/manifests";
import { DOWNLOAD_SYSTEMS, type DownloadSystem, isVersion, type ToolRelease } from "../release.ts";
import { readTree } from "./files.ts";
import { windowBundle } from "./window-bundle.ts";
import { FIXTURE_ROOTS } from "./working-tree.ts";

// Writes the bundle of a browser tool's desktop version for one system: the built shell and the
// tool's built app (window-bundle.ts). scripts/window-package.sh puts it after the program.
// Usage: window-bundle-cli.ts --tool ID --system windows|linux --version X.Y.Z --out FILE
//        [--leave-out NAME]... [--shell DIR] [--fixtures]
// --shell names a built shell other than apps/shell/dist, which a test uses.
// The tool `openware` is the Openware app, whose bundle holds the shell alone.
// --fixtures also knows the test apps in tests/security/tools, whose folders are their builds.
// --leave-out names a file at the top of the tool's build that is no part of the app: a download
// an earlier packaging left there, or agent.mjs, which only Node runs.

const { values: options } = parseArgs({
	options: {
		tool: { type: "string" },
		system: { type: "string" },
		version: { type: "string" },
		out: { type: "string" },
		"leave-out": { type: "string", multiple: true, default: [] },
		shell: { type: "string" },
		fixtures: { type: "boolean", default: false },
	},
});

function fail(message: string): never {
	console.error(message);
	process.exit(2);
}

const { tool: id, system, version, out } = options;
if (id === undefined || system === undefined || version === undefined || out === undefined)
	fail("usage: --tool ID --system windows|linux --version X.Y.Z --out FILE [--leave-out NAME]...");
if (!(DOWNLOAD_SYSTEMS as readonly string[]).includes(system))
	fail(`${system} is not a system: ${DOWNLOAD_SYSTEMS.join(", ")}`);
if (!isVersion(version)) fail(`${version} is not a version such as 0.1.47`);

const root = resolve(import.meta.dirname, "../../../..");
const openware = {
	id: "openware",
	name: "Openware",
	description: "",
	project: "openware",
	capabilities: [],
	telemetryEvents: [],
	dir: null,
};
const registry = loadRegistry(root, options.fixtures ? FIXTURE_ROOTS : {});
const tools = registry.tools;
const tool = [openware, ...tools].find((entry) => entry.id === id);
if (tool === undefined) fail(`${id} is not a tool of this repository`);
const built = tool.dir?.startsWith("tests/security/") ? "" : "dist";
const dist = tool.dir === null ? null : join(root, tool.dir, built);
const shell = resolve(options.shell ?? join(root, "apps/shell/dist"));
for (const [what, dir] of [
	[`${id} is not built`, dist],
	["the shell is not built", shell],
] as const) {
	if (dir !== null && !existsSync(join(dir, "index.html")))
		fail(`${what}: ${dir} has no index.html`);
}

const left = new Set(options["leave-out"]);
const bundle = await windowBundle({
	system: system as DownloadSystem,
	app: {
		id: tool.id,
		name: tool.name,
		description: tool.description,
		project: tool.project,
		capabilities: tool.capabilities as ToolRelease["capabilities"],
		telemetry_events: tool.telemetryEvents,
		version,
	},
	shell: readTree(shell),
	tool: dist === null ? [] : readTree(dist).filter((file) => !left.has(file.path)),
});
writeFileSync(out, bundle);
