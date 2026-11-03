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

function parseSources(root: string, files: ToolFile[]): TsProject {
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
	for (const file of files) {
		if (TS_FILE.test(file.path)) project.addSourceFileAtPath(join(root, file.path));
	}
	return project;
}

export function buildContext(root: string, structure: Structure): Context {
	const files = listToolFiles(root).map((path) => ({
		path,
		tool: toolOf(path),
		role: matchRole(structure, path),
	}));
	const project = parseSources(root, files);
	const sources = new Map(
		files
			.filter((file) => TS_FILE.test(file.path))
			.flatMap((file) => {
				const source = project.getSourceFile(join(root, file.path));
				return source === undefined ? [] : [[file.path, source] as const];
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
