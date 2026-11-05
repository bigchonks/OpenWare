import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadRegistry } from "@suite/structure/manifests";
import { buildId, digestFiles } from "../build-id.ts";
import type { Release, ToolRelease } from "../release.ts";
import { readTree } from "./files.ts";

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

/** Each tool's build output: tools/<id>/dist, or the fixture directory itself for test fixtures. */
export async function localBuilds(root: string, fixtures: boolean): Promise<LocalBuild[]> {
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
		const build = await buildId(await digestFiles(readTree(dir)));
		const tool: ToolRelease = {
			id: entry.id,
			name: entry.name,
			description: entry.description,
			project: entry.project,
			capabilities: entry.capabilities as ToolRelease["capabilities"],
			telemetry_events: entry.telemetryEvents,
			build,
			commit: UNKNOWN_COMMIT,
		};
		builds.push({ tool, dir });
	}
	return builds;
}

export function localRelease(builds: LocalBuild[], now: Date): Release {
	return {
		id: `${now
			.toISOString()
			.replace(/[-:]/g, "")
			.replace(/\.\d+Z$/, "Z")}-00000000`,
		environment: "production",
		created_at: now.toISOString(),
		commit: UNKNOWN_COMMIT,
		origin: "build",
		from: null,
		tools: builds.map((build) => build.tool),
	};
}
