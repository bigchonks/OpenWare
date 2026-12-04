import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse as parseToml } from "smol-toml";
import type { NameStyle } from "../config.ts";
import { projectOf } from "../manifests.ts";
import { isCamel, isKebab, isPascal, toCamel, toKebab, toStyle } from "../names.ts";
import { readProjects } from "../repo.ts";
import {
	componentFiles,
	crateFiles,
	type Files,
	featureFiles,
	LOGIC_TEST_IMPORTS,
	logicFiles,
} from "./templates.ts";
import { toolFiles } from "./tool-templates.ts";

export class ScaffoldError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "ScaffoldError";
	}
}

function requireKebab(kind: string, name: string): void {
	if (!isKebab(name)) {
		throw new ScaffoldError(`The ${kind} name must be kebab-case, like pdf-merge. Got "${name}".`);
	}
}

/** The directory of a browser tool. The templates hold TypeScript and WebAssembly crates only. */
function requireTool(root: string, tool: string): string {
	requireKebab("tool", tool);
	const dir = `tools/${tool}`;
	if (!existsSync(join(root, dir, "tool.yaml"))) {
		throw new ScaffoldError(`There is no tool ${tool}: ${dir}/tool.yaml does not exist.`);
	}
	if (projectOf(readProjects(root), tool)?.kind === "native") {
		throw new ScaffoldError(
			`${tool} is a native tool, and openware new writes files for browser tools only. docs/structure.md lists where a native tool's Rust files go.`,
		);
	}
	return dir;
}

function requireFeature(root: string, tool: string, feature: string): string {
	requireKebab("feature", feature);
	const dir = `${requireTool(root, tool)}/src/features/${feature}`;
	if (!existsSync(join(root, dir, "index.ts"))) {
		throw new ScaffoldError(
			`Feature ${feature} does not exist. Create it first: openware new feature ${tool} ${feature}`,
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

const NAMES: Record<NameStyle, { is: (name: string) => boolean; what: string; example: string }> = {
	camelCase: { is: isCamel, what: "A logic function", example: "parseRange" },
	PascalCase: { is: isPascal, what: "A component", example: "PageList" },
};

/** `PDFViewer` -> `pdf-viewer`: a run of capitals is one word, up to the capital that starts the next. */
function kebabWithAcronyms(name: string): string {
	return toKebab(name.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2"));
}

/**
 * The file name for `name`, given in kebab-case or in `style`. The checker derives a file's export
 * from its name, so a name the file name does not lead back to is refused.
 */
function fileNameFor(name: string, style: NameStyle): string {
	if (isKebab(name)) return name;
	const { is, what, example } = NAMES[style];
	if (!is(name)) {
		throw new ScaffoldError(`${what} name must be ${style}, like ${example}. Got "${name}".`);
	}
	const file = toKebab(name);
	if (toStyle(file, style) !== name) {
		const kebab = kebabWithAcronyms(name);
		throw new ScaffoldError(
			`${name} does not fit a file name: ${file} would have to export ${toStyle(file, style)}. Give the name in kebab-case, like ${kebab}, which exports ${toStyle(kebab, style)}.`,
		);
	}
	return file;
}

/** Words a function in a module cannot be named. */
const RESERVED_WORDS = new Set(
	`arguments await break case catch class const continue debugger default delete do else enum eval
	export extends false finally for function if implements import in instanceof interface let new
	null package private protected public return static super switch this throw true try typeof var
	void while with yield`.split(/\s+/),
);

export function newLogic(root: string, tool: string, feature: string, name: string): string[] {
	const dir = requireFeature(root, tool, feature);
	const file = fileNameFor(name, "camelCase");
	if (RESERVED_WORDS.has(toCamel(file))) {
		throw new ScaffoldError(
			`"${name}" is a reserved word in JavaScript and cannot name a function. Pick another name, like deletePages.`,
		);
	}
	if (LOGIC_TEST_IMPORTS.includes(toCamel(file))) {
		throw new ScaffoldError(
			`"${name}" is a name the function's test imports from vitest, so the test could not import the function too. Pick another name, like describePages.`,
		);
	}
	return writeAll(root, dir, logicFiles(file));
}

export function newComponent(root: string, tool: string, feature: string, name: string): string[] {
	const dir = requireFeature(root, tool, feature);
	return writeAll(root, dir, componentFiles(fileNameFor(name, "PascalCase")));
}

/** The `[package] name` of every crate in the Cargo workspace, with its directory. */
function workspaceCrates(root: string): Map<string, string> {
	const crates = new Map<string, string>();
	const subdirs = (dir: string) =>
		existsSync(join(root, dir))
			? readdirSync(join(root, dir), { withFileTypes: true })
					.filter((entry) => entry.isDirectory())
					.map((entry) => `${dir}/${entry.name}`)
			: [];
	for (const dir of subdirs("tools").flatMap((tool) => subdirs(`${tool}/crates`))) {
		const manifest = join(root, dir, "Cargo.toml");
		if (!existsSync(manifest)) continue;
		const { package: pkg } = parseToml(readFileSync(manifest, "utf8")) as {
			package?: { name?: unknown };
		};
		if (typeof pkg?.name === "string") crates.set(pkg.name, dir);
	}
	return crates;
}

/** Owner scaffolding: Cargo.toml and Cargo.lock are owner files. */
export function newCrate(root: string, tool: string, name: string): string[] {
	requireKebab("crate", name);
	const dir = `${requireTool(root, tool)}/crates/${name}`;
	if (existsSync(join(root, dir))) {
		throw new ScaffoldError(`Crate ${name} already exists in ${dir}.`);
	}
	const taken = workspaceCrates(root).get(name);
	if (taken !== undefined) {
		throw new ScaffoldError(
			`The crate name ${name} is already used by ${taken}. Every crate in the Cargo workspace needs its own name.`,
		);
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
