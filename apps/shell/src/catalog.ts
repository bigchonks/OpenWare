import type { ShellTool } from "./releases.ts";

const ACRONYMS = new Set([
	"ai",
	"api",
	"csv",
	"gif",
	"html",
	"jpg",
	"json",
	"ocr",
	"pdf",
	"png",
	"qr",
	"svg",
	"url",
	"xml",
]);

/** A readable name for a project id: "pdf-toolkit" becomes "PDF toolkit". */
export function projectLabel(id: string): string {
	return id
		.split("-")
		.filter((word) => word !== "")
		.map((word, index) => {
			if (ACRONYMS.has(word)) return word.toUpperCase();
			return index === 0 ? `${word.charAt(0).toUpperCase()}${word.slice(1)}` : word;
		})
		.join(" ");
}

export interface Category {
	id: string;
	label: string;
}

/**
 * Orders categories by label, ignoring case. Not localeCompare: its first call loads the browser's
 * collation data, which made the catalog's first render tens of milliseconds slower.
 */
function byLabel(a: Category, b: Category): number {
	const [first, second] = [a.label.toLowerCase(), b.label.toLowerCase()];
	if (first === second) return 0;
	return first < second ? -1 : 1;
}

/** One category per project, named after its tool when it has only one, sorted by name. */
export function categoriesOf(tools: readonly ShellTool[]): Category[] {
	const byProject = new Map<string, ShellTool[]>();
	for (const tool of tools)
		byProject.set(tool.project, [...(byProject.get(tool.project) ?? []), tool]);
	return [...byProject]
		.map(([id, members]) => {
			const [only] = members;
			return { id, label: members.length === 1 && only ? only.name : projectLabel(id) };
		})
		.sort(byLabel);
}

/** Whether a tool's name, description or project contains every word of a search. */
export function matchesSearch(tool: ShellTool, query: string): boolean {
	const text = `${tool.name} ${tool.description} ${projectLabel(tool.project)}`.toLowerCase();
	return query
		.toLowerCase()
		.split(/\s+/u)
		.every((word) => text.includes(word));
}

/** The result count in words, for example "1 app in PDF toolkit for “merge”". */
export function resultSummary(count: number, query: string, category?: string): string {
	const apps = count === 1 ? "1 app" : `${count === 0 ? "No" : count} apps`;
	const within = category === undefined ? "" : ` in ${category}`;
	const words = query.trim();
	return `${apps}${within}${words === "" ? "" : ` for “${words}”`}`;
}
