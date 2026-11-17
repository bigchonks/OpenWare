import { resolve } from "node:path";
import { relativePath } from "../repo.ts";

export interface PathScope {
	/** Whether a repository-relative file lies under one of the requested paths. */
	includes: (file: string) => boolean;
	/** The tools the requested paths lie in; undefined when they reach every tool. */
	tools: ReadonlySet<string> | undefined;
}

/**
 * What the paths given to a check cover (absolute, or relative to `cwd`). No path, the root or a
 * path outside one tool covers everything.
 */
export function pathScope(root: string, paths: string[] = [], cwd: string = root): PathScope {
	const prefixes = paths.map((path) => relativePath(root, resolve(cwd, path)).replace(/\/$/, ""));
	if (prefixes.length === 0 || prefixes.includes("")) {
		return { includes: () => true, tools: undefined };
	}
	const tools = prefixes.flatMap((prefix) => /^tools\/([^/]+)/.exec(prefix)?.[1] ?? []);
	return {
		includes: (file) => prefixes.some((prefix) => file === prefix || file.startsWith(`${prefix}/`)),
		tools: tools.length === prefixes.length ? new Set(tools) : undefined,
	};
}
