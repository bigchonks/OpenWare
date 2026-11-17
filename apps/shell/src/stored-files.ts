import { createResource } from "solid-js";
import { releases } from "./releases.ts";
import { listAllScratch, type StoredFile } from "./services/scratch.ts";

export interface ToolFiles {
	tool: string;
	name: string;
	/** The app's project, which picks its tile colour. */
	project: string;
	files: StoredFile[];
	used: number;
}

function group(files: StoredFile[]): ToolFiles[] {
	const byTool = new Map<string, StoredFile[]>();
	for (const file of files) {
		const entries = byTool.get(file.tool);
		if (entries === undefined) byTool.set(file.tool, [file]);
		else entries.push(file);
	}
	return [...byTool.entries()]
		.map(([tool, entries]) => ({
			tool,
			name: releases.find(tool)?.name ?? tool,
			project: releases.find(tool)?.project ?? tool,
			files: entries.sort((a, b) => a.path.localeCompare(b.path)),
			used: entries.reduce((total, file) => total + file.size, 0),
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Scratch files grouped by tool, reloaded with `refetch` after a change. `files` is undefined
 * until they are read; `failed` says the browser's storage could not be read, until a `refetch`
 * succeeds.
 */
export function createStoredFiles() {
	const [stored, { refetch }] = createResource(async () => group(await listAllScratch()));
	const failed = () => stored.error !== undefined;
	// Reading a resource that failed throws, and nothing would catch it.
	const files = () => (failed() ? undefined : stored());
	return { files, failed, refetch };
}
