import { functionLimitFindings } from "./limits.ts";
import { lineOf, rustFunctions, stripRust } from "./rust-source.ts";
import { type Context, code, type Finding, finding, type ToolFile } from "./types.ts";

const FORBID_UNSAFE = /^#!\[\s*forbid\s*\(\s*unsafe_code\s*\)\s*\]/;
const MODULE = /^mod\s+[a-z_][a-z0-9_]*$/;
const REEXPORT = /^pub\s+use\s/;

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

function checkAttributes(
	file: ToolFile,
	text: string,
	stripped: string,
	forbidden: string[],
): Finding[] {
	if (forbidden.length === 0) return [];
	const lint = new RegExp(`(^|[\\s,(])(${forbidden.join("|")})\\s*\\(`);
	return [...stripped.matchAll(/#!?\[([^\]]*)\]/g)].flatMap((match) => {
		const name = lint.exec(match[1] ?? "")?.[2];
		if (name === undefined) return [];
		return [
			finding(
				"rust-forbidden-attribute",
				file.path,
				`${code(`#[${name}(...)]`)} switches a lint off, which is never allowed. Remove it and fix the code the lint reports.`,
				lineOf(text, match.index),
			),
		];
	});
}

export function checkRust(context: Context): Finding[] {
	const { rust, limits } = context.structure;
	return context.files.flatMap((file) => {
		if (!file.path.endsWith(".rs") || file.role === undefined) return [];
		const text = context.read(file.path);
		const stripped = stripRust(text);
		return [
			...(file.role.exports === "reexport-only"
				? checkCrateApi(file, text, stripped, rust.forbidUnsafe)
				: []),
			...checkUnsafe(file, text, stripped),
			...checkAttributes(file, text, stripped, rust.forbiddenAttributes),
			...functionLimitFindings(file.path, rustFunctions(text), limits, true),
		];
	});
}
