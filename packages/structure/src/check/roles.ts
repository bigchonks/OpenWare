import { loadRegistry, ManifestError } from "../manifests.ts";
import { dirOf, isKebab, isSnake, toKebab, toSnake } from "../names.ts";
import { type Context, code, type Finding, finding, type ToolFile } from "./types.ts";

const FIXED_NAME_ROLES = new Set([
	// A catalog is named by its language's code, such as pt-BR.
	"locale",
	"manifest",
	"package",
	"tsconfig",
	"html",
	"crate-manifest",
	"native-manifest",
	"native-lockfile",
]);
const NAMED_DIRS = /^(tools\/[^/]+)(?:\/(src\/features|crates|tests\/e2e)\/([^/]+))?/;

function placementHint(file: ToolFile): string {
	if (file.link === true) {
		return "It is a symbolic link, and a tool holds regular files only. Put the content in a file with a role.";
	}
	if (file.tool === "") return "Every tool lives in its own directory, tools/<tool-id>/.";
	if (/\.tsx?$/.test(file.path)) {
		return (
			"Code used by one feature goes in src/features/<feature>/logic/ (functions) or ui/ (components). " +
			"Code used by two or more features goes in src/shared/. A test sits next to the file it tests."
		);
	}
	if (file.path.endsWith(".rs")) {
		return `Rust code goes in tools/${file.tool}/crates/<crate>/src/ or crates/<crate>/benches/.`;
	}
	return "Remove it, or move it to a place listed in structure.yaml (see docs/structure.md).";
}

function unknownFiles(context: Context): Finding[] {
	return context.files
		.filter((file) => file.role === undefined)
		.map((file) =>
			finding(
				"unknown-file",
				file.path,
				`${code(file.path)} does not match any role in structure.yaml. ${placementHint(file)}`,
			),
		);
}

function fileName(path: string): string {
	return path.split("/").at(-1) ?? path;
}

function fixedFileName(name: string): string | undefined {
	const parts = name.split(".");
	const extension = parts.pop() ?? "";
	if (extension === "rs") {
		const stem = parts.join(".");
		return isSnake(stem) ? undefined : `${toSnake(stem)}.rs`;
	}
	if (parts.every(isKebab)) return undefined;
	return [...parts.map(toKebab), extension].join(".");
}

function badFileNames(context: Context): Finding[] {
	return context.files.flatMap((file) => {
		if (file.role === undefined || FIXED_NAME_ROLES.has(file.role.id)) return [];
		const name = fileName(file.path);
		const fixed = fixedFileName(name);
		if (fixed === undefined) return [];
		const style = name.endsWith(".rs") ? "snake_case" : "kebab-case";
		const target = `${dirOf(file.path)}/${fixed}`;
		return [
			finding("naming", file.path, `${code(name)} is not ${style}; rename it to ${code(target)}.`),
		];
	});
}

function badDirNames(context: Context): Finding[] {
	const seen = new Map<string, Finding>();
	for (const file of context.files) {
		const match = NAMED_DIRS.exec(file.path);
		const tool = file.tool;
		if (tool !== "" && !isKebab(tool) && !seen.has(`tools/${tool}`)) {
			const message = `Tool directory ${code(tool)} is not kebab-case; rename it to ${code(`tools/${toKebab(tool)}/`)}.`;
			seen.set(`tools/${tool}`, finding("naming", file.path, message));
		}
		const [, base, kind, name] = match ?? [];
		if (base === undefined || kind === undefined || name === undefined || isKebab(name)) continue;
		const dir = `${base}/${kind}/${name}`;
		if (seen.has(dir)) continue;
		const message = `Directory ${code(dir)} is not kebab-case; rename it to ${code(`${base}/${kind}/${toKebab(name)}/`)}.`;
		seen.set(dir, finding("naming", file.path, message));
	}
	return [...seen.values()];
}

function manifestFindings(context: Context): Finding[] {
	const tools = new Set(context.files.map((file) => file.tool).filter((tool) => tool !== ""));
	const missing = [...tools]
		.filter((tool) => !context.byPath.has(`tools/${tool}/tool.yaml`))
		.map((tool) =>
			finding(
				"manifest",
				`tools/${tool}`,
				`tools/${tool}/ has no tool.yaml. Add ${code(`tools/${tool}/tool.yaml`)} with the tool's id, name and capabilities.`,
			),
		);
	try {
		loadRegistry(context.root);
		return missing;
	} catch (error) {
		if (!(error instanceof ManifestError)) throw error;
		const invalid = error.problems.map((problem) => {
			const file = problem.split(":")[0] ?? "";
			return finding(
				"manifest",
				file === "projects.yaml" ? "product/projects.yaml" : file,
				problem,
			);
		});
		return [...missing, ...invalid];
	}
}

export function checkRoles(context: Context): Finding[] {
	return [
		...unknownFiles(context),
		...badFileNames(context),
		...badDirNames(context),
		...manifestFindings(context),
	];
}
