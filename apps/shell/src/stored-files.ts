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
	for (const file of files) byTool.set(file.tool, [...(byTool.get(file.tool) ?? []), file]);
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

/** Scratch files grouped by tool, reloaded with `refetch` after a change. */
export function createStoredFiles() {
	const [files, { refetch }] = createResource(async () => group(await listAllScratch()));
	return { files, refetch };
}
