import { sha256Hex } from "./release.ts";

export { isBuildPath, MAX_PATH_LENGTH } from "./release.ts";

export interface BuildFile {
	path: string;
	data: Uint8Array<ArrayBuffer>;
}

export interface FileDigest {
	path: string;
	sha256: string;
	size: number;
}

/** The order of a build's file list: by path, as plain code units. */
export const byPath = (a: { path: string }, b: { path: string }): number =>
	a.path < b.path ? -1 : a.path > b.path ? 1 : 0;

export async function digestFile({ path, data }: BuildFile): Promise<FileDigest> {
	return { path, sha256: await sha256Hex(data), size: data.length };
}

export async function digestFiles(files: BuildFile[]): Promise<FileDigest[]> {
	return (await Promise.all(files.map(digestFile))).sort(byPath);
}

/**
 * The content hash that names a build: SHA-256 over one "<file sha256> <path>" line per file,
 * sorted by path, cut to 32 hex characters. subnet/releaser computes the same value.
 */
export async function buildId(digests: FileDigest[]): Promise<string> {
	const sorted = [...digests].sort(byPath);
	const listing = sorted.map((file) => `${file.sha256} ${file.path}\n`).join("");
	return (await sha256Hex(listing)).slice(0, 32);
}
