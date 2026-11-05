import { sha256Hex } from "./release.ts";

export interface BuildFile {
	path: string;
	data: Uint8Array<ArrayBuffer>;
}

export interface FileDigest {
	path: string;
	sha256: string;
	size: number;
}

const SEGMENT = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;
export const MAX_PATH_LENGTH = 200;

/** Build file paths are relative, ASCII, and never start a segment with a dot. */
export function isBuildPath(path: string): boolean {
	return path.length <= MAX_PATH_LENGTH && path.split("/").every((part) => SEGMENT.test(part));
}

export async function digestFiles(files: BuildFile[]): Promise<FileDigest[]> {
	const digests = await Promise.all(
		files.map(async ({ path, data }) => ({
			path,
			sha256: await sha256Hex(data),
			size: data.length,
		})),
	);
	return digests.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/**
 * The content hash that names a build: SHA-256 over one "<file sha256> <path>" line per file,
 * sorted by path, cut to 32 hex characters. subnet/releaser computes the same value.
 */
export async function buildId(digests: FileDigest[]): Promise<string> {
	const sorted = [...digests].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
	const listing = sorted.map((file) => `${file.sha256} ${file.path}\n`).join("");
	return (await sha256Hex(listing)).slice(0, 32);
}
