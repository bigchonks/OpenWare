import { ALLOWED_PACKAGES_TOKEN } from "../config.ts";
import { stem, toKebab } from "../names.ts";
import {
	collectImports,
	type ImportRef,
	type ImportTarget,
	packageMatches,
	resolveImport,
	restrictedSubpaths,
} from "./resolve.ts";
import { type Context, code, type Finding, featureOf, finding, type ToolFile } from "./types.ts";

interface ImportCase {
	context: Context;
	file: ToolFile;
	ref: ImportRef;
	target: ImportTarget;
}

function projectPackages(context: Context, tool: string): string[] {
	return context.projects.get(tool)?.allowed_packages ?? [];
}

function allowedEntries(context: Context, file: ToolFile): string[] {
	return context.structure.imports.get(file.role?.id ?? "") ?? [];
}

function describeAllowed(context: Context, file: ToolFile): string {
	const entries = allowedEntries(context, file).map((entry) => {
		if (entry !== ALLOWED_PACKAGES_TOKEN) return entry;
		const packages = projectPackages(context, file.tool);
		return `allowed_packages (${packages.length === 0 ? "none" : packages.join(", ")})`;
	});
	return entries.length === 0 ? "nothing" : entries.join(", ");
}

function packageAllowed({ context, file, ref }: ImportCase): boolean {
	const entries = allowedEntries(context, file);
	const project = projectPackages(context, file.tool);
	const restricted = restrictedSubpaths(context.structure.imports);
	if (packageMatches(ref.specifier, entries, restricted)) return true;
	if (entries.includes(ALLOWED_PACKAGES_TOKEN) && packageMatches(ref.specifier, project)) {
		return true;
	}
	return (
		ref.typeOnly &&
		packageMatches(ref.specifier, [...context.structure.platformPackages, ...project], restricted)
	);
}

function targetRole({ context, target }: ImportCase): string | undefined {
	if (target.kind === "crate") return "crate-api";
	if (target.kind === "file") return context.byPath.get(target.path)?.role?.id;
	return undefined;
}

function hint(item: ImportCase, role: string | undefined): string {
	const { context, file, ref, target } = item;
	if (role === "crate-api") {
		return " Call the crate from a function in the feature's logic/ folder and import that function.";
	}
	if (target.kind === "package") {
		const known = [...context.structure.platformPackages, ...projectPackages(context, file.tool)];
		if (
			!packageMatches(ref.specifier, known) &&
			!packageMatches(ref.specifier, allowedEntries(context, file))
		) {
			const project = context.projects.get(file.tool)?.id ?? file.tool;
			return ` ${code(target.name)} is not in allowed_packages of project ${code(project)} in product/projects.yaml. Use a browser API or ask the owner to add the package.`;
		}
	}
	if (file.role?.pure === true) {
		return " Logic must be pure: keep side effects in state.ts or a component, and pass data into the logic function.";
	}
	return "";
}

function notAllowed(item: ImportCase, what: string, role: string | undefined): Finding {
	const { context, file, ref } = item;
	const source = file.role?.id ?? "";
	return finding(
		"import-not-allowed",
		file.path,
		`${source} files may not import ${what}. Allowed for ${source}: ${describeAllowed(context, file)}.${hint(item, role)}`,
		ref.line,
	);
}

function checkPermission(item: ImportCase): Finding[] {
	const { target, ref } = item;
	if (target.kind === "package") {
		return packageAllowed(item) ? [] : [notAllowed(item, code(ref.specifier), undefined)];
	}
	const role = targetRole(item);
	if (role === undefined || allowedEntries(item.context, item.file).includes(role)) return [];
	return [notAllowed(item, `${code(ref.specifier)} (a ${role} file)`, role)];
}

function crossFeature(item: ImportCase): Finding[] {
	const { file, ref, target } = item;
	if (target.kind !== "file" || item.context.structure.crossFeatureImports !== "deny") return [];
	const from = featureOf(file.path);
	const to = featureOf(target.path);
	if (from === undefined || to === undefined || from === to) return [];
	const shared = `tools/${file.tool}/src/shared/${toKebab(stem(target.path))}.ts`;
	const fix = target.path.endsWith(".ts")
		? `If both features need it, move it to ${code(shared)} and import it from there.`
		: "If both features need it, move the shared code into src/shared/.";
	return [
		finding(
			"cross-feature-import",
			file.path,
			`Feature ${code(from)} imports ${code(ref.specifier)} from feature ${code(to)}. Features never import each other. ${fix}`,
			ref.line,
		),
	];
}

function checkImport(item: ImportCase): Finding[] {
	const { file, ref, target } = item;
	const at = (rule: string, message: string) => [finding(rule, file.path, message, ref.line)];
	if (target.kind === "outside") {
		return at(
			"import-escapes-tool",
			`${code(ref.specifier)} points outside tools/${file.tool}/. A tool may only import its own files and allowed packages.`,
		);
	}
	if (target.kind === "file" && !target.exists) {
		return at(
			"import-unresolved",
			`${code(ref.specifier)} does not exist (looked for ${code(target.path)}).`,
		);
	}
	if (target.kind === "crate" && (!target.exists || target.deep)) {
		return at(
			"import-unresolved",
			`${code(ref.specifier)} is not a crate of this tool. Import a crate as \`@crates/<crate>\`, where tools/${file.tool}/crates/<crate>/src/lib.rs exists.`,
		);
	}
	const cross = crossFeature(item);
	return cross.length > 0 ? cross : checkPermission(item);
}

export function checkImports(context: Context): Finding[] {
	const exists = (path: string) => context.byPath.has(path);
	return context.files.flatMap((file) => {
		const source = context.sources.get(file.path);
		if (source === undefined || file.role === undefined) return [];
		return collectImports(source).flatMap((ref) =>
			checkImport({ context, file, ref, target: resolveImport(file.path, ref.specifier, exists) }),
		);
	});
}
