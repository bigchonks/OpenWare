import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadRegistry } from "@openware/structure/manifests";
import { buildId, digestFiles } from "../build-id.ts";
import {
	isVersion,
	OPENWARE_APP_ID,
	type Release,
	releaseStamp,
	type ToolDownload,
	type ToolRelease,
} from "../release.ts";
import { readTree, treeListing } from "./files.ts";

export { readTree };

export const FIXTURE_ROOTS = {
	extraToolRoots: ["tests/security/tools", "tests"],
	extraProjectsFiles: ["tests/security/projects.yaml", "tests/practice/projects.yaml"],
};

const UNKNOWN_COMMIT = "0".repeat(40);

/**
 * The platform's own desktop programs: where scripts/openware-package.sh leaves each one's build, and
 * how a release names it.
 */
const PLATFORM_PROGRAMS = [
	{
		id: OPENWARE_APP_ID,
		dir: "apps/desktop",
		name: "Openware",
		description: "Install, open and update every Openware app from one place.",
	},
];

export interface LocalBuild {
	tool: ToolRelease;
	dir: string;
}

/**
 * The list of downloads that packaging leaves in a build: a desktop tool's programs
 * (scripts/native-package.sh), or a browser tool's desktop version (scripts/window-package.sh).
 */
export const DOWNLOADS_FILE = "downloads.json";

/** A build with downloads that also holds this file is a browser tool's: the app the shell frames. */
const BROWSER_ENTRY = "index.html";

/** A build's downloads: none for a browser tool, and null when the list is there but is not one. */
function downloadsOf(dir: string): ToolDownload[] | undefined | null {
	const listing = join(dir, DOWNLOADS_FILE);
	if (!existsSync(listing)) return undefined;
	try {
		const downloads: unknown = JSON.parse(readFileSync(listing, "utf8"));
		return Array.isArray(downloads) ? (downloads as ToolDownload[]) : null;
	} catch {
		return null;
	}
}

/** What a server that reads the builds over and over keeps from one read to the next. */
export interface BuildMemory {
	/** Build ids by build directory, each with the listing of the files it was worked out from. */
	ids: Map<string, { listing: string; build: string }>;
	/** Warnings already given, so that each is given once. */
	warned: Set<string>;
}

export const buildMemory = (): BuildMemory => ({ ids: new Map(), warned: new Set() });

function warn(message: string, memory: BuildMemory | undefined): void {
	if (memory?.warned.has(message)) return;
	memory?.warned.add(message);
	console.warn(message);
}

/** The build id of the files under `dir`, read and hashed only when their listing changed. */
async function buildIdOf(dir: string, memory: BuildMemory | undefined): Promise<string> {
	if (memory === undefined) return buildId(await digestFiles(readTree(dir)));
	// Listed before the files are read, so a build rewritten in between is read again next time.
	const listing = treeListing(dir);
	const known = memory.ids.get(dir);
	if (known?.listing === listing) return known.build;
	const build = await buildId(await digestFiles(readTree(dir)));
	memory.ids.set(dir, { listing, build });
	return build;
}

/** The version that packaging a tool leaves in its build, on one line. */
const VERSION_FILE = "version.txt";

function versionOf(dir: string): string | undefined {
	const file = join(dir, VERSION_FILE);
	const version = existsSync(file) ? readFileSync(file, "utf8").trim() : undefined;
	return isVersion(version) ? version : undefined;
}

interface Listed {
	id: string;
	name: string;
	description: string;
	project: string;
	capabilities: string[];
	telemetryEvents: string[];
	opens?: string[];
}

/**
 * The build in `dir` as the release entry of `entry`. Null, with a warning, for a desktop build
 * whose list of downloads cannot be read: without the list it would pass for a browser tool's.
 */
async function buildOf(
	entry: Listed,
	dir: string,
	memory: BuildMemory | undefined,
): Promise<LocalBuild | null> {
	const downloads = downloadsOf(dir);
	if (downloads === null) {
		warn(`${entry.id} is left out: its ${DOWNLOADS_FILE} is not a JSON list`, memory);
		return null;
	}
	const build = await buildIdOf(dir, memory);
	const version = versionOf(dir);
	const tool: ToolRelease = {
		id: entry.id,
		name: entry.name,
		description: entry.description,
		project: entry.project,
		capabilities: entry.capabilities as ToolRelease["capabilities"],
		telemetry_events: entry.telemetryEvents,
		...(entry.opens === undefined || entry.opens.length === 0 ? {} : { opens: entry.opens }),
		build,
		commit: UNKNOWN_COMMIT,
		...(downloads === undefined ? {} : { downloads }),
		...(downloads !== undefined && existsSync(join(dir, BROWSER_ENTRY)) ? { browser: true } : {}),
		...(version === undefined ? {} : { version }),
	};
	return { tool, dir };
}

/** The builds of the platform's own programs, each once packaging has left one with its downloads. */
async function programBuilds(root: string, memory: BuildMemory | undefined): Promise<LocalBuild[]> {
	const builds: LocalBuild[] = [];
	for (const program of PLATFORM_PROGRAMS) {
		const dist = join(root, program.dir, "dist");
		if (!existsSync(join(dist, DOWNLOADS_FILE))) continue;
		const entry = { ...program, project: program.id, capabilities: [], telemetryEvents: [] };
		const build = await buildOf(entry, dist, memory);
		if (build !== null) builds.push(build);
	}
	return builds;
}

/**
 * Each tool's build output: tools/<id>/dist, or the fixture directory itself for test fixtures,
 * and those of the platform's own programs that have been packaged.
 */
export async function localBuilds(
	root: string,
	fixtures: boolean,
	memory?: BuildMemory,
): Promise<LocalBuild[]> {
	const registry = loadRegistry(root, fixtures ? FIXTURE_ROOTS : {});
	const builds: LocalBuild[] = [];
	for (const entry of registry.tools) {
		const dist = join(root, entry.dir, "dist");
		const dir = existsSync(dist)
			? dist
			: entry.dir.startsWith("tests/security/")
				? join(root, entry.dir)
				: null;
		if (dir === null) continue;
		const build = await buildOf(entry, dir, memory);
		if (build !== null) builds.push(build);
	}
	return [...builds, ...(await programBuilds(root, memory))];
}

export function localRelease(builds: LocalBuild[], now: Date): Release {
	return {
		id: `${releaseStamp(now)}-00000000`,
		environment: "production",
		created_at: now.toISOString(),
		commit: UNKNOWN_COMMIT,
		origin: "build",
		from: null,
		tools: builds.map((build) => build.tool),
	};
}
