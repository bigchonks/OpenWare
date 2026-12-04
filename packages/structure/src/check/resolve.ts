import { posix } from "node:path";
import { Node, type SourceFile, SyntaxKind } from "ts-morph";
import { dirOf } from "../names.ts";
import { buildUrl } from "./syntax.ts";

export interface ImportRef {
	specifier: string;
	line: number;
	typeOnly: boolean;
}

export type ImportTarget =
	| { kind: "file"; path: string; exists: boolean }
	| { kind: "outside"; path: string }
	| { kind: "crate"; crate: string; path: string; exists: boolean; deep: boolean }
	| { kind: "package"; name: string };

function dynamicImports(source: SourceFile): ImportRef[] {
	return source.getDescendantsOfKind(SyntaxKind.CallExpression).flatMap((call) => {
		const [argument] = call.getArguments();
		if (call.getExpression().getKind() !== SyntaxKind.ImportKeyword) return [];
		if (argument === undefined || !Node.isStringLiteral(argument)) return [];
		return [
			{ specifier: argument.getLiteralValue(), line: call.getStartLineNumber(), typeOnly: false },
		];
	});
}

/** Files named by `new URL("./x.ts", import.meta.url)`, which the build bundles as it does an import. */
function urlReferences(source: SourceFile): ImportRef[] {
	return source.getDescendantsOfKind(SyntaxKind.NewExpression).flatMap((call) => {
		const specifier = buildUrl(call.compilerNode)?.path;
		if (specifier === undefined || !specifier.startsWith(".")) return [];
		return [{ specifier, line: call.getStartLineNumber(), typeOnly: false }];
	});
}

/**
 * Every module a file depends on: imports, `export ... from`, `import("...")` and
 * `new URL("...", import.meta.url)`.
 */
export function collectImports(source: SourceFile): ImportRef[] {
	const imports = source.getImportDeclarations().map((node) => ({
		specifier: node.getModuleSpecifierValue(),
		line: node.getStartLineNumber(),
		typeOnly: node.isTypeOnly(),
	}));
	const reexports = source.getExportDeclarations().flatMap((node) => {
		const specifier = node.getModuleSpecifierValue();
		if (specifier === undefined) return [];
		return [{ specifier, line: node.getStartLineNumber(), typeOnly: node.isTypeOnly() }];
	});
	return [...imports, ...reexports, ...dynamicImports(source), ...urlReferences(source)];
}

function packageName(specifier: string): string {
	const parts = specifier.split("/");
	return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : (parts[0] ?? specifier);
}

const covers = (name: string, specifier: string): boolean =>
	specifier === name || specifier.startsWith(`${name}/`);

/**
 * Whether `specifier` is one of `packages` or a subpath of one (`solid-js` covers `solid-js/web`).
 * A subpath in `restricted` (such as `@openware/tool-sdk/testing`) is only covered when listed itself.
 */
export function packageMatches(
	specifier: string,
	packages: readonly string[],
	restricted: readonly string[] = [],
): boolean {
	const limit = restricted.find((subpath) => covers(subpath, specifier));
	if (limit !== undefined)
		return packages.some((name) => covers(name, specifier) && covers(limit, name));
	return packages.some((name) => covers(name, specifier));
}

/** Package subpaths named in structure.yaml imports. They are allowed only where listed. */
export function restrictedSubpaths(imports: ReadonlyMap<string, readonly string[]>): string[] {
	return [...new Set([...imports.values()].flat())].filter((entry) => packageName(entry) !== entry);
}

const SOURCE_EXTENSIONS = ["", ".ts", ".tsx", "/index.ts"];

export function resolveImport(
	from: string,
	specifier: string,
	exists: (path: string) => boolean,
): ImportTarget {
	const tool = /^tools\/[^/]+\//.exec(from)?.[0] ?? "tools/";
	if (specifier.startsWith("/")) return { kind: "outside", path: specifier };
	if (specifier.startsWith(".")) {
		const base = posix.normalize(posix.join(dirOf(from), specifier));
		if (!base.startsWith(tool)) return { kind: "outside", path: base };
		const path = SOURCE_EXTENSIONS.map((ext) => base + ext).find(exists);
		return { kind: "file", path: path ?? base, exists: path !== undefined };
	}
	if (specifier.startsWith("@crates/")) {
		const [, crate = "", ...rest] = specifier.split("/");
		const path = `${tool}crates/${crate}/src/lib.rs`;
		return { kind: "crate", crate, path, exists: exists(path), deep: rest.length > 0 };
	}
	return { kind: "package", name: packageName(specifier) };
}
