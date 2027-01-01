import type { SourceFile } from "ts-morph";
import type { Role, Structure } from "../config.ts";
import type { Project } from "../manifests.ts";

export interface Finding {
	rule: string;
	file: string;
	line?: number;
	message: string;
}

export interface ToolFile {
	path: string;
	tool: string;
	role: Role | undefined;
	/** True for a symbolic link. A link has no role and is never read. */
	link?: boolean;
}

export interface Context {
	root: string;
	structure: Structure;
	files: ToolFile[];
	byPath: Map<string, ToolFile>;
	projects: Map<string, Project>;
	sources: Map<string, SourceFile>;
	read: (path: string) => string;
	/** The files that changed since the last check that passed; undefined when that is not known. */
	changed?: ReadonlySet<string> | undefined;
}

/** `context` with only the files that changed, for rules that judge each file by itself. */
export function onlyChanged(context: Context): Context {
	const { changed } = context;
	if (changed === undefined) return context;
	return { ...context, files: context.files.filter((file) => changed.has(file.path)) };
}

export type Rule = (context: Context) => Finding[];

export function finding(rule: string, file: string, message: string, line?: number): Finding {
	return line === undefined ? { rule, file, message } : { rule, file, line, message };
}

/** Orders findings by file, then line, then rule. */
export function compareFindings(a: Finding, b: Finding): number {
	return (
		a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0) || a.rule.localeCompare(b.rule)
	);
}

export function hasRole(file: ToolFile, ...ids: string[]): boolean {
	return file.role !== undefined && ids.includes(file.role.id);
}

/** `tools/example/src/features/inspect/logic/x.ts` -> `inspect`. */
export function featureOf(path: string): string | undefined {
	return /^tools\/[^/]+\/src\/features\/([^/]+)\//.exec(path)?.[1];
}

/** The 1-based line of `position` in `text`. */
export function lineAt(text: string, position: number): number {
	let line = 1;
	for (
		let index = text.indexOf("\n");
		index !== -1 && index < position;
		index = text.indexOf("\n", index + 1)
	) {
		line += 1;
	}
	return line;
}

export function code(text: string): string {
	return `\`${text}\``;
}
