import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { BuildFile } from "../build-id.ts";

/** The path of every file under `dir`, relative to it and absolute. */
function filesUnder(dir: string): { path: string; file: string }[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const file = join(entry.parentPath, entry.name);
			return { path: relative(dir, file).split(sep).join("/"), file };
		});
}

/** Every file under `dir`, with paths relative to it. */
export function readTree(dir: string): BuildFile[] {
	return filesUnder(dir).map(({ path, file }) => ({
		path,
		data: new Uint8Array(readFileSync(file)),
	}));
}

/**
 * The path, size and modification time of every file under `dir`, without reading any. Writing a
 * build again changes it, so an equal listing means the files are the ones read before.
 */
export function treeListing(dir: string): string {
	return filesUnder(dir)
		.map(({ path, file }) => {
			const { size, mtimeMs } = statSync(file);
			return `${path}\t${size}\t${mtimeMs}`;
		})
		.sort()
		.join("\n");
}
