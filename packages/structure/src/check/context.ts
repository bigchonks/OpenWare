import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Project as TsProject, ts } from "ts-morph";
import { matchRole, type Structure } from "../config.ts";
import type { Project } from "../manifests.ts";
import { listToolFiles, readProjects } from "../repo.ts";
import type { Context, ToolFile } from "./types.ts";

const TS_FILE = /\.tsx?$/;

function toolOf(path: string): string {
	return /^tools\/([^/]+)\//.exec(path)?.[1] ?? "";
}

function projectsByTool(root: string, files: ToolFile[]): Map<string, Project> {
	const projects = readProjects(root);
	const byTool = new Map<string, Project>();
	for (const tool of new Set(files.map((file) => file.tool))) {
		const project = projects.find((p) => p.paths?.includes(`tools/${tool}/**`));
		if (project !== undefined) byTool.set(tool, project);
	}
	return byTool;
}

/** Parses TypeScript files without type information or module resolution. Paths are relative to `root`. */
export function parseTypeScript(root: string, paths: string[]): TsProject {
	const project = new TsProject({
		skipAddingFilesFromTsConfig: true,
		skipFileDependencyResolution: true,
		compilerOptions: {
			noLib: true,
			noResolve: true,
			types: [],
			jsx: ts.JsxEmit.Preserve,
			allowJs: false,
		},
	});
	for (const path of paths) project.addSourceFileAtPath(join(root, path));
	return project;
}

export function buildContext(root: string, structure: Structure): Context {
	const files = listToolFiles(root).map((path) => ({
		path,
		tool: toolOf(path),
		role: matchRole(structure, path),
	}));
	const paths = files.map((file) => file.path).filter((path) => TS_FILE.test(path));
	const project = parseTypeScript(root, paths);
	const sources = new Map(
		paths.flatMap((path) => {
			const source = project.getSourceFile(join(root, path));
			return source === undefined ? [] : [[path, source] as const];
		}),
	);
	const cache = new Map<string, string>();
	return {
		root,
		structure,
		files,
		byPath: new Map(files.map((file) => [file.path, file])),
		projects: projectsByTool(root, files),
		sources,
		read(path) {
			const cached = cache.get(path);
			if (cached !== undefined) return cached;
			const text = readFileSync(join(root, path), "utf8");
			cache.set(path, text);
			return text;
		},
	};
}
