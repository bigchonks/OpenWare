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
}

export interface Context {
	root: string;
	structure: Structure;
	files: ToolFile[];
	byPath: Map<string, ToolFile>;
	projects: Map<string, Project>;
	sources: Map<string, SourceFile>;
	read: (path: string) => string;
}

export type Rule = (context: Context) => Finding[];

export function finding(rule: string, file: string, message: string, line?: number): Finding {
	return line === undefined ? { rule, file, message } : { rule, file, line, message };
}

export function hasRole(file: ToolFile, ...ids: string[]): boolean {
	return file.role !== undefined && ids.includes(file.role.id);
}

/** `tools/example/src/features/inspect/logic/x.ts` -> `inspect`. */
export function featureOf(path: string): string | undefined {
	return /^tools\/[^/]+\/src\/features\/([^/]+)\//.exec(path)?.[1];
}

export function code(text: string): string {
	return `\`${text}\``;
}
