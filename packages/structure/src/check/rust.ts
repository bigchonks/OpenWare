import { functionLimitFindings } from "./limits.ts";
import { lineOf, rustFunctions, stripRust } from "./rust-source.ts";
import {
	type Context,
	code,
	type Finding,
	featureOf,
	finding,
	hasRole,
	type ToolFile,
} from "./types.ts";

const FORBID_UNSAFE = /^#!\[\s*forbid\s*\(\s*unsafe_code\s*\)\s*\]/;
const MODULE = /^mod\s+[a-z_][a-z0-9_]*$/;
const REEXPORT = /^pub\s+use\s/;
const WORD_START = "(?<![A-Za-z0-9_])";
const WORD_END = "(?![A-Za-z0-9_])";

interface Item {
	text: string;
	start: number;
}

function matchingBracket(source: string, start: number, open: string, close: string): number {
	let depth = 0;
	for (let index = start; index < source.length; index += 1) {
		if (source[index] === open) depth += 1;
		if (source[index] === close) depth -= 1;
		if (depth === 0) return index + 1;
	}
	return source.length;
}

function itemEnd(source: string, start: number): number {
	if (source.startsWith("#", start)) {
		return matchingBracket(source, source.indexOf("[", start), "[", "]");
	}
	const semicolon = source.indexOf(";", start);
	const brace = source.indexOf("{", start);
	const isUse = REEXPORT.test(source.slice(start, start + 8));
	if (brace !== -1 && (semicolon === -1 || brace < semicolon) && !isUse) {
		return matchingBracket(source, brace, "{", "}");
	}
	return semicolon === -1 ? source.length : semicolon + 1;
}

/** Top-level items of stripped Rust source: attributes, declarations and blocks. */
function topLevelItems(source: string): Item[] {
	const items: Item[] = [];
	let index = source.search(/\S/);
	while (index !== -1 && index < source.length) {
		const end = itemEnd(source, index);
		items.push({ text: source.slice(index, end).replace(/;$/, "").trim(), start: index });
		const next = source.slice(end).search(/\S/);
		index = next === -1 ? -1 : end + next;
	}
	return items;
}

function isReexportItem(item: Item): boolean {
	return item.text.startsWith("#![") || MODULE.test(item.text) || REEXPORT.test(item.text);
}

function checkCrateApi(
	file: ToolFile,
	text: string,
	stripped: string,
	forbidUnsafe: boolean,
): Finding[] {
	const found: Finding[] = [];
	if (forbidUnsafe && !FORBID_UNSAFE.test(stripped.trimStart())) {
		const message = `${code(file.path)} must start with ${code("#![forbid(unsafe_code)]")}. Add it as the first line.`;
		found.push(finding("rust-forbid-unsafe", file.path, message, 1));
	}
	for (const item of topLevelItems(stripped).filter((entry) => !isReexportItem(entry))) {
		const message =
			`${code("lib.rs")} may only declare modules and re-export from them, like ${code("mod merge;")} and ${code("pub use merge::merge_pages;")}. ` +
			"Move this code into a module file next to lib.rs.";
		found.push(finding("rust-reexport-only", file.path, message, lineOf(text, item.start)));
	}
	return found;
}

function checkUnsafe(file: ToolFile, text: string, stripped: string): Finding[] {
	return [...stripped.matchAll(/\bunsafe\b/g)].map((match) =>
		finding(
			"rust-unsafe",
			file.path,
			`${code("unsafe")} is not allowed. Write safe Rust; every crate is compiled with ${code("#![forbid(unsafe_code)]")}.`,
			lineOf(text, match.index),
		),
	);
}

interface Attribute {
	/** Offset of the `#`. */
	start: number;
	/** Offset of the text between the brackets. */
	bodyStart: number;
	body: string;
}

/**
 * What follows the `#` of an attribute. `#`, `!` and `[` are separate tokens to the compiler, so
 * space between them does not hide an attribute.
 */
const AFTER_HASH = String.raw`\s*!?\s*\[`;
const ATTRIBUTE_OPEN = new RegExp(`#${AFTER_HASH}`, "g");
/** A `#` that opens no attribute. The one in a raw identifier, like `r#type`, is part of a name. */
const STRAY_HASH = new RegExp(`(?<!${WORD_START}r(?=#[A-Za-z_]))#(?!${AFTER_HASH})`, "g");

/** Every `#[...]` and `#![...]` of stripped source, up to the bracket that closes it. */
function attributesOf(stripped: string): Attribute[] {
	return [...stripped.matchAll(ATTRIBUTE_OPEN)].map((match) => {
		const open = match.index + match[0].length - 1;
		const end = matchingBracket(stripped, open, "[", "]");
		return { start: match.index, bodyStart: open + 1, body: stripped.slice(open + 1, end - 1) };
	});
}

function checkAttributes(
	file: ToolFile,
	text: string,
	attributes: Attribute[],
	forbidden: string[],
): Finding[] {
	if (forbidden.length === 0) return [];
	const lint = new RegExp(`(^|[\\s,(])(${forbidden.join("|")})\\s*\\(`);
	return attributes.flatMap((attribute) => {
		const name = lint.exec(attribute.body)?.[2];
		if (name === undefined) return [];
		return [
			finding(
				"rust-forbidden-attribute",
				file.path,
				`${code(`#[${name}(...)]`)} switches a lint off, which is never allowed. Remove it and fix the code the lint reports.`,
				lineOf(text, attribute.start),
			),
		];
	});
}

/**
 * Attributes a macro puts together: a variable inside the brackets, or a `#` that a macro can
 * join to brackets from elsewhere. The compiler sees an attribute there that this check cannot read.
 */
function checkBuiltAttributes(
	file: ToolFile,
	text: string,
	stripped: string,
	attributes: Attribute[],
): Finding[] {
	const variables = attributes
		.filter((attribute) => attribute.body.includes("$"))
		.map((attribute) =>
			finding(
				"rust-forbidden-attribute",
				file.path,
				`This attribute holds a macro variable, so the checker cannot read the attribute the compiler sees. Write every attribute out in full, like ${code("#[derive(Debug)]")}, and keep ${code("$")} variables out of its brackets.`,
				lineOf(text, attribute.start),
			),
		);
	const strays = [...stripped.matchAll(STRAY_HASH)].map((match) =>
		finding(
			"rust-forbidden-attribute",
			file.path,
			`This ${code("#")} opens no attribute, and a macro could join it to brackets from elsewhere into one the checker cannot read. Write every attribute out in full, like ${code("#[derive(Debug)]")}.`,
			lineOf(text, match.index),
		),
	);
	return [...variables, ...strays];
}

const PATH_KEY = /(?:^|[\s,(])path\s*=/g;
const MODULE_PATH = /^[\w.-]+(?:\/[\w.-]+)*$/;

/** A `#[path]` value that stays in the folder of the file, so the checker lists the module it loads. */
function isLocalModulePath(value: string | undefined): boolean {
	return value !== undefined && MODULE_PATH.test(value) && !value.split("/").includes("..");
}

function checkModulePaths(file: ToolFile, text: string, attributes: Attribute[]): Finding[] {
	return attributes.flatMap((attribute) => {
		if (!/^\s*(?:path|cfg_attr)\b/.test(attribute.body)) return [];
		const local = [...attribute.body.matchAll(PATH_KEY)].every((key) => {
			const value = attribute.bodyStart + key.index + key[0].length;
			return isLocalModulePath(/^\s*"([^"\\]*)"/.exec(text.slice(value))?.[1]);
		});
		if (local) return [];
		return [
			finding(
				"rust-module-path",
				file.path,
				`${code("#[path]")} may only name a module file in this folder or below it, as a plain string like ${code('#[path = "play-at-speed/mod.rs"]')}, so the checker reads the file the compiler loads.`,
				lineOf(text, attribute.start),
			),
		];
	});
}

function checkForbiddenPaths(
	file: ToolFile,
	text: string,
	stripped: string,
	forbidden: string[],
): Finding[] {
	return forbidden.flatMap((path) => {
		const pattern = new RegExp(
			`${WORD_START}${path.split("::").join("\\s*::\\s*")}${WORD_END}`,
			"g",
		);
		return [...stripped.matchAll(pattern)].map((match) =>
			finding(
				"rust-forbidden-path",
				file.path,
				`${code(path)} is not allowed in tool code; ${code("rust.forbidden_paths")} in structure.yaml lists it. A tool reaches the network and the system only through the platform: the bridge for a browser tool, ${code("openware_native")} for a native tool.`,
				lineOf(text, match.index),
			),
		);
	});
}

/** A path as a pattern that matches it where it is written, whatever the spacing around `::`. */
function pathPattern(path: string): RegExp {
	return new RegExp(`${WORD_START}${path.split("::").join("\\s*::\\s*")}${WORD_END}`, "g");
}

const TEST_MODULE = /#\[\s*cfg\s*\(\s*test\s*\)\s*\]\s*(?:pub\s*(?:\([^)]*\)\s*)?)?mod\s+\w+\s*\{/g;

/** The source with its test modules blanked, so that what is left keeps its offsets. */
function withoutTests(stripped: string): string {
	let left = stripped;
	for (const match of stripped.matchAll(TEST_MODULE)) {
		const open = match.index + match[0].length - 1;
		const end = matchingBracket(stripped, open, "{", "}");
		const blank = stripped.slice(match.index, end).replace(/[^\n]/g, " ");
		left = left.slice(0, match.index) + blank + left.slice(end);
	}
	return left;
}

/** Every path a `use` names, with its braces written out: `std::{env, fs}` is two paths. */
function usedPaths(tree: string): string[] {
	const open = tree.indexOf("{");
	if (open === -1) return [tree.replace(/\s+as\s.*$/s, "").replace(/\s/g, "")];
	const before = tree.slice(0, open);
	const inside = tree.slice(open + 1, matchingBracket(tree, open, "{", "}") - 1);
	const parts: string[] = [];
	let [depth, from] = [0, 0];
	for (let index = 0; index <= inside.length; index += 1) {
		if (inside[index] === "{") depth += 1;
		if (inside[index] === "}") depth -= 1;
		if (index === inside.length || (inside[index] === "," && depth === 0)) {
			parts.push(inside.slice(from, index));
			from = index + 1;
		}
	}
	return parts
		.filter((part) => part.trim() !== "")
		.flatMap((part) => usedPaths(`${before}${part.trim()}`));
}

const USE = new RegExp(`${WORD_START}use\\s+([^;]+);`, "g");
const TEST_FILE = /(^|[/_])tests\.rs$/;

/** What a native tool may reach only through the platform's crate: `rust.platform_only`. */
function checkPlatformOnly(
	file: ToolFile,
	text: string,
	stripped: string,
	platformOnly: string[],
): Finding[] {
	if (!file.role?.id.startsWith("native-") || TEST_FILE.test(file.path)) return [];
	const source = withoutTests(stripped);
	const places = platformOnly.flatMap((path) =>
		[...source.matchAll(pathPattern(path))].map((match) => ({ path, at: match.index })),
	);
	for (const use of source.matchAll(USE)) {
		if (!use[1]?.includes("{")) continue;
		const used = usedPaths(use[1]).map((path) => `${path.replace(/::self$/, "")}::`);
		const named = platformOnly.filter((path) => used.some((name) => name.startsWith(`${path}::`)));
		places.push(...named.map((path) => ({ path, at: use.index })));
	}
	return places.map(({ path, at }) =>
		finding(
			"rust-platform-only",
			file.path,
			`${code(path)} is not for a tool to use; ${code("rust.platform_only")} in structure.yaml lists it. Reach files, sound, settings, the clock and background work through ${code("openware_native")}, which runs on the desktop and in a browser (packages/native-sdk/README.md, Reaching the computer).`,
			lineOf(text, at),
		),
	);
}

/** What a file may not use because of its place in a native tool: `rust.layers` by role. */
function checkLayers(
	file: ToolFile,
	text: string,
	stripped: string,
	layers: Map<string, string[]>,
): Finding[] {
	const forbidden = layers.get(file.role?.id ?? "") ?? [];
	return forbidden.flatMap((path) =>
		[...stripped.matchAll(pathPattern(path))].map((match) =>
			finding(
				"rust-layer",
				file.path,
				`${code(path)} is not for this file to use; ${code("rust.layers")} in structure.yaml lists what each part of a native tool may not reach. The model and the headless binary hold no interface code, and neither the model nor ${code("shared/")} depends on a feature or on the app.`,
				lineOf(text, match.index),
			),
		),
	);
}

const FEATURE_PATH = new RegExp(
	`${WORD_START}crate\\s*::\\s*features\\s*::\\s*([a-z_][a-z0-9_]*)`,
	"g",
);

/** Another feature named by its path from a file of a native tool's feature. */
function checkCrossFeature(file: ToolFile, text: string, stripped: string): Finding[] {
	const own = featureOf(file.path)?.replaceAll("-", "_");
	if (own === undefined || !hasRole(file, "native-feature")) return [];
	return [...stripped.matchAll(FEATURE_PATH)]
		.filter((match) => match[1] !== own)
		.map((match) =>
			finding(
				"cross-feature-import",
				file.path,
				`This file of the feature ${code(own)} uses the feature ${code(match[1] ?? "")}. A feature uses only its own files, ${code("model/")} and ${code("shared/")}: move what both need into ${code("shared/")}, and state both need into ${code("model/")}.`,
				lineOf(text, match.index),
			),
		);
}

const USE_ITEM = new RegExp(`${WORD_START}use\\s+(?=[A-Za-z_:{*])[^;]*;`, "g");

/**
 * Where stripped source calls a macro, as `name!(...)`, or imports it under another name, as
 * `use std::name as other;`. A value called `name` is neither, also in `name != other`.
 */
function macroUses(stripped: string, name: string): number[] {
	const call = new RegExp(`${WORD_START}${name}\\s*!(?!=)`, "g");
	const alias = new RegExp(`${WORD_START}${name}\\s+as${WORD_END}`, "g");
	const calls = [...stripped.matchAll(call)].map((match) => match.index);
	const aliases = [...stripped.matchAll(USE_ITEM)].flatMap((item) =>
		[...item[0].matchAll(alias)].map((match) => item.index + match.index),
	);
	return [...calls, ...aliases];
}

function checkForbiddenMacros(
	file: ToolFile,
	text: string,
	stripped: string,
	forbidden: string[],
): Finding[] {
	return forbidden.flatMap((name) =>
		macroUses(stripped, name).map((offset) =>
			finding(
				"rust-forbidden-macro",
				file.path,
				`${code(`${name}!`)} is not allowed in tool code, under its own name or another; ${code("rust.forbidden_macros")} in structure.yaml lists it. Write the code in a module file of the tool and declare it with ${code("mod")}.`,
				lineOf(text, offset),
			),
		),
	);
}

const EXTERN = new RegExp(`${WORD_START}extern${WORD_END}`, "g");

/** Imports into a WebAssembly crate: `extern` blocks, which wasm-bindgen fills from JavaScript, and its `link_to!`. */
function checkJsImports(file: ToolFile, text: string, stripped: string): Finding[] {
	if (!hasRole(file, "crate-api", "crate-module", "crate-bench")) return [];
	const externs = [...stripped.matchAll(EXTERN)].map((match) => ({
		name: "extern",
		offset: match.index,
	}));
	const links = macroUses(stripped, "link_to").map((offset) => ({ name: "link_to!", offset }));
	return [...externs, ...links].map(({ name, offset }) =>
		finding(
			"rust-js-import",
			file.path,
			`${code(name)} brings code from outside the crate into it, such as JavaScript through wasm-bindgen. A crate only exports functions: take the data as parameters and return the result.`,
			lineOf(text, offset),
		),
	);
}

export function checkRust(context: Context): Finding[] {
	const { rust, limits } = context.structure;
	return context.files.flatMap((file) => {
		if (!file.path.endsWith(".rs") || file.role === undefined) return [];
		const text = context.read(file.path);
		const stripped = stripRust(text);
		const attributes = attributesOf(stripped);
		return [
			...(file.role.exports === "reexport-only"
				? checkCrateApi(file, text, stripped, rust.forbidUnsafe)
				: []),
			...checkUnsafe(file, text, stripped),
			...checkAttributes(file, text, attributes, rust.forbiddenAttributes),
			...checkBuiltAttributes(file, text, stripped, attributes),
			...checkModulePaths(file, text, attributes),
			...checkForbiddenPaths(file, text, stripped, rust.forbiddenPaths),
			...checkForbiddenMacros(file, text, stripped, rust.forbiddenMacros),
			...checkLayers(file, text, stripped, rust.layers),
			...checkPlatformOnly(file, text, stripped, rust.platformOnly),
			...(context.structure.crossFeatureImports === "deny"
				? checkCrossFeature(file, text, stripped)
				: []),
			...checkJsImports(file, text, stripped),
			...functionLimitFindings(file.path, rustFunctions(text), limits),
		];
	});
}
