import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadRegistry } from "@suite/structure/manifests";
import { buildId, digestFiles } from "../build-id.ts";
import {
	isVersion,
	type Release,
	releaseStamp,
	type ToolDownload,
	type ToolRelease,
} from "../release.ts";
import { readTree, treeListing } from "./files.ts";

export { readTree };

export const FIXTURE_ROOTS = {
	extraToolRoots: ["tests/security/tools"],
	extraProjectsFile: "tests/security/projects.yaml",
};

const UNKNOWN_COMMIT = "0".repeat(40);

export interface LocalBuild {
	tool: ToolRelease;
	dir: string;
}

/** The list of downloads that packaging a desktop tool leaves in its build. */
export const DOWNLOADS_FILE = "downloads.json";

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

/**
 * Each tool's build output: tools/<id>/dist, or the fixture directory itself for test fixtures.
 * A desktop tool whose list of downloads cannot be read is left out, with a warning: without the
 * list its build would pass for a browser tool's.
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
			: entry.dir.startsWith("tests/")
				? join(root, entry.dir)
				: null;
		if (dir === null) continue;
		const downloads = downloadsOf(dir);
		if (downloads === null) {
			warn(`${entry.id} is left out: its ${DOWNLOADS_FILE} is not a JSON list`, memory);
			continue;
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
			build,
			commit: UNKNOWN_COMMIT,
			...(downloads === undefined ? {} : { downloads }),
			...(version === undefined ? {} : { version }),
		};
		builds.push({ tool, dir });
	}
	return builds;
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
