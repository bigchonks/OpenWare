import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { BuildFile } from "../build-id.ts";

/** Every file under `dir`, with paths relative to it. */
export function readTree(dir: string): BuildFile[] {
	return readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const path = join(entry.parentPath, entry.name);
			return {
				path: relative(dir, path).split(sep).join("/"),
				data: new Uint8Array(readFileSync(path)),
			};
		});
}
