import { type BuildFile, digestFiles } from "@openware/platform/build-id";
import type { ReleaseStore } from "../src/store.ts";

export const TOKEN = "test-token";

/** Stores a build as a finished upload leaves it. */
export async function storeBuild(
	store: ReleaseStore,
	{ tool, build }: { tool: string; build: string },
	buildFiles: BuildFile[],
	createdAt = "",
): Promise<void> {
	const digests = await digestFiles(buildFiles);
	for (const { path, data } of buildFiles) {
		const sha256 = digests.find((digest) => digest.path === path)?.sha256 ?? "";
		await store.putBuildFile({ tool, build, path }, data, sha256);
	}
	await store.putBuildRecord(tool, build, { created_at: createdAt, files: digests });
}
