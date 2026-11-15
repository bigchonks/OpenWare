import type { EnvironmentConfig } from "../src/environments.ts";
import type { Environment, Release, ToolRelease } from "../src/release.ts";
import { releaseKeys } from "../src/store.ts";
import { COMMIT_A, desktopFiles, files, type MemoryBucket } from "../src/testing.ts";

export const CONFIGS: EnvironmentConfig[] = [
	{
		name: "production",
		shell_origin: "http://app.localhost:4173",
		tools_origin: "http://{tool}.tools.localhost:4174",
	},
	{
		name: "staging",
		shell_origin: "http://staging.app.localhost:4173",
		tools_origin: "http://{tool}.staging-tools.localhost:4174",
	},
];

/** Writes a tool's build and makes a release of it current, as the release service would. */
export async function seedRelease(
	bucket: MemoryBucket,
	environment: Environment,
	tool: ToolRelease,
	version: string,
): Promise<Release> {
	for (const file of tool.downloads === undefined ? files(version) : desktopFiles(version))
		await bucket.put(releaseKeys.buildFile(tool.id, tool.build, file.path), file.data);
	const release: Release = {
		id: "20261105T080000Z-00000000",
		environment,
		created_at: "2026-11-05T08:00:00.000Z",
		commit: COMMIT_A,
		origin: "build",
		from: null,
		tools: [tool],
	};
	await bucket.put(releaseKeys.release(environment, release.id), JSON.stringify(release));
	await bucket.put(releaseKeys.current(environment), release.id);
	return release;
}

export async function setDisabled(bucket: MemoryBucket, tools: string[]): Promise<void> {
	await bucket.put(releaseKeys.disabled, JSON.stringify({ tools }));
}
