import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isCamel, isKebab, isPascal, toCamel, toPascal } from "../names.ts";
import { componentFiles, crateFiles, type Files, featureFiles, logicFiles } from "./templates.ts";
import { toolFiles } from "./tool-templates.ts";

export class ScaffoldError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ScaffoldError";
	}
}

function requireTool(root: string, tool: string): string {
	const dir = `tools/${tool}`;
	if (!existsSync(join(root, dir, "tool.yaml"))) {
		throw new ScaffoldError(`There is no tool ${tool}: ${dir}/tool.yaml does not exist.`);
	}
	return dir;
}

function requireKebab(kind: string, name: string): void {
	if (!isKebab(name)) {
		throw new ScaffoldError(`The ${kind} name must be kebab-case, like pdf-merge. Got "${name}".`);
	}
}

function requireFeature(root: string, tool: string, feature: string): string {
	requireKebab("feature", feature);
	const dir = `${requireTool(root, tool)}/src/features/${feature}`;
	if (!existsSync(join(root, dir, "index.ts"))) {
		throw new ScaffoldError(
			`Feature ${feature} does not exist. Create it first: suite new feature ${tool} ${feature}`,
		);
	}
	return dir;
}

/** Writes `files` under `dir`. Refuses to overwrite, and writes nothing if any file already exists. */
function writeAll(root: string, dir: string, files: Files): string[] {
	const paths = Object.keys(files).map((file) => `${dir}/${file}`);
	const taken = paths.filter((path) => existsSync(join(root, path)));
	if (taken.length > 0) throw new ScaffoldError(`Already exists: ${taken.join(", ")}`);
	for (const [file, content] of Object.entries(files)) {
		const path = join(root, dir, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, content, { flag: "wx" });
	}
	return paths;
}

export function newFeature(root: string, tool: string, feature: string): string[] {
	requireKebab("feature", feature);
	const dir = `${requireTool(root, tool)}/src/features/${feature}`;
	if (existsSync(join(root, dir))) {
		throw new ScaffoldError(`Feature ${feature} already exists in ${dir}.`);
	}
	return writeAll(root, dir, featureFiles(feature));
}

export function newLogic(root: string, tool: string, feature: string, name: string): string[] {
	const dir = requireFeature(root, tool, feature);
	const exported = isKebab(name) ? toCamel(name) : name;
	if (!isCamel(exported)) {
		throw new ScaffoldError(
			`A logic function name must be camelCase, like parseRange. Got "${name}".`,
		);
	}
	return writeAll(root, dir, logicFiles(exported));
}

export function newComponent(root: string, tool: string, feature: string, name: string): string[] {
	const dir = requireFeature(root, tool, feature);
	const exported = isKebab(name) ? toPascal(name) : name;
	if (!isPascal(exported)) {
		throw new ScaffoldError(`A component name must be PascalCase, like PageList. Got "${name}".`);
	}
	return writeAll(root, dir, componentFiles(exported));
}

export function newCrate(root: string, tool: string, name: string): string[] {
	requireKebab("crate", name);
	const dir = `${requireTool(root, tool)}/crates/${name}`;
	if (existsSync(join(root, dir))) {
		throw new ScaffoldError(`Crate ${name} already exists in ${dir}.`);
	}
	return writeAll(root, dir, crateFiles(name));
}

const TOOL_NAME = /^[^<>{}&"\\\p{Cc}]{1,60}$/u;

/** Owner scaffolding for a new project's tool. The owner adds the project to product/projects.yaml. */
export function newTool(root: string, id: string, name: string): string[] {
	requireKebab("tool", id);
	if (id.length > 40) throw new ScaffoldError(`A tool id has at most 40 characters. Got "${id}".`);
	if (!TOOL_NAME.test(name) || name.trim() !== name) {
		throw new ScaffoldError(
			`A tool name has 1 to 60 characters, without surrounding spaces or any of < > { } & " \\. Got "${name}".`,
		);
	}
	const dir = `tools/${id}`;
	if (existsSync(join(root, dir))) throw new ScaffoldError(`${dir} already exists.`);
	return writeAll(root, dir, toolFiles(id, name));
}
