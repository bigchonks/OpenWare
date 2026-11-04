import { Node, type SourceFile, type Statement } from "ts-morph";
import type { Role } from "../config.ts";
import { dirOf, isPascal, stem, toKebab, toStyle } from "../names.ts";
import { type Context, code, type Finding, finding, type ToolFile } from "./types.ts";

interface Exported {
	name: string;
	line: number;
}

function typeNames(source: SourceFile): Set<string> {
	return new Set([
		...source.getInterfaces().map((node) => node.getName()),
		...source.getTypeAliases().map((node) => node.getName()),
	]);
}

function declarationExports(statement: Statement): string[] {
	if (Node.isFunctionDeclaration(statement) && !statement.hasBody()) return [];
	if (
		Node.isFunctionDeclaration(statement) ||
		Node.isClassDeclaration(statement) ||
		Node.isEnumDeclaration(statement) ||
		Node.isModuleDeclaration(statement)
	) {
		if (!statement.hasExportKeyword()) return [];
		return [statement.hasDefaultKeyword() ? "default" : (statement.getName() ?? "default")];
	}
	if (Node.isVariableStatement(statement) && statement.hasExportKeyword()) {
		return statement.getDeclarations().map((declaration) => declaration.getName());
	}
	if (Node.isExportAssignment(statement)) return ["default"];
	return [];
}

function exportDeclarationNames(statement: Statement, types: Set<string>): string[] {
	if (!Node.isExportDeclaration(statement) || statement.isTypeOnly()) return [];
	const namespace = statement.getNamespaceExport();
	if (namespace !== undefined) return [namespace.getName()];
	if (!statement.hasNamedExports()) return ["*"];
	const local = !statement.hasModuleSpecifier();
	return statement
		.getNamedExports()
		.filter((specifier) => !specifier.isTypeOnly())
		.filter((specifier) => !(local && types.has(specifier.getName())))
		.map((specifier) => specifier.getAliasNode()?.getText() ?? specifier.getName());
}

/** Exports that exist at runtime. Interfaces, type aliases and `export type` are left out. */
export function runtimeExports(source: SourceFile): Exported[] {
	const types = typeNames(source);
	return source
		.getStatements()
		.flatMap((statement) =>
			[...declarationExports(statement), ...exportDeclarationNames(statement, types)].map(
				(name) => ({ name, line: statement.getStartLineNumber() }),
			),
		);
}

function kind(role: Role): string {
	return role.naming === "PascalCase" ? "component" : "function";
}

function extension(path: string): string {
	return path.slice(path.lastIndexOf("."));
}

function destination(file: ToolFile, name: string): string {
	const dir = dirOf(file.path);
	if (file.role?.id === "component" && !isPascal(name)) {
		return `${dirOf(dir)}/logic/${toKebab(name)}.ts`;
	}
	return `${dir}/${toKebab(name)}${extension(file.path)}`;
}

function extraExport(file: ToolFile, role: Role, expected: string, extra: Exported): Finding {
	const name = code(extra.name);
	const message =
		extra.name === "default" || extra.name === "*"
			? `${code(file.path)} must only export ${code(expected)}; remove the ${extra.name === "*" ? "`export *`" : "default export"}.`
			: `${code(file.path)} exports ${code(expected)} and also ${name}. A ${role.id} file exports one ${kind(role)}. ` +
				`If ${name} is only used in this file, remove its \`export\` keyword. ` +
				`Otherwise move it to ${code(destination(file, extra.name))}.`;
	return finding("exports-one", file.path, message, extra.line);
}

function wrongName(file: ToolFile, expected: string, actual: Exported): Finding {
	const fileName = file.path.split("/").at(-1) ?? file.path;
	const message =
		actual.name === "default" || actual.name === "*"
			? `${code(fileName)} must use a named export: \`export function ${expected}\`.`
			: `${code(fileName)} exports ${code(actual.name)}, but its file name requires ${code(expected)}. ` +
				`Rename the export to ${code(expected)}, or rename the file to ${code(`${toKebab(actual.name)}${extension(file.path)}`)}.`;
	return finding("export-name", file.path, message, actual.line);
}

function checkSingleExport(file: ToolFile, role: Role, source: SourceFile): Finding[] {
	const expected = toStyle(stem(file.path), role.naming ?? "camelCase");
	const exported = runtimeExports(source);
	if (exported.length === 0) {
		return [
			finding(
				"exports-one",
				file.path,
				`${code(file.path)} has no runtime export. A ${role.id} file exports exactly one ${kind(role)}, named ${code(expected)}.`,
			),
		];
	}
	const match = exported.find((item) => item.name === expected);
	if (match === undefined && exported.length === 1 && exported[0] !== undefined) {
		return [wrongName(file, expected, exported[0])];
	}
	return exported
		.filter((item) => item !== match)
		.map((item) => extraExport(file, role, expected, item));
}

function isReexport(statement: Statement): boolean {
	return Node.isExportDeclaration(statement) && statement.hasModuleSpecifier();
}

function checkReexportOnly(file: ToolFile, source: SourceFile): Finding[] {
	return source
		.getStatements()
		.filter((statement) => !isReexport(statement))
		.map((statement) =>
			finding(
				"reexport-only",
				file.path,
				`${code(file.path)} may only re-export, like \`export { MergePanel } from "./ui/merge-panel.tsx";\`. ` +
					"Move this code into a file under ui/ or logic/, or into state.ts, and re-export it from there.",
				statement.getStartLineNumber(),
			),
		);
}

export function checkExports(context: Context): Finding[] {
	return context.files.flatMap((file) => {
		const source = context.sources.get(file.path);
		const role = file.role;
		if (source === undefined || role === undefined) return [];
		if (role.exports === "one") return checkSingleExport(file, role, source);
		if (role.exports === "reexport-only") return checkReexportOnly(file, source);
		return [];
	});
}
