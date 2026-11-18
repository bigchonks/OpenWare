import type { FunctionInfo } from "./limits.ts";

const IDENT = /[A-Za-z0-9_]/;

function lineCommentEnd(text: string, start: number): number {
	const end = text.indexOf("\n", start);
	return end === -1 ? text.length : end;
}

function blockCommentEnd(text: string, start: number): number {
	let depth = 0;
	for (let index = start; index < text.length - 1; index += 1) {
		const pair = text.slice(index, index + 2);
		if (pair === "/*") depth += 1;
		if (pair === "*/") depth -= 1;
		if (pair === "/*" || pair === "*/") index += 1;
		if (depth === 0) return index + 1;
	}
	return text.length;
}

function stringEnd(text: string, start: number): number {
	for (let index = start + 1; index < text.length; index += 1) {
		if (text[index] === "\\") index += 1;
		else if (text[index] === '"') return index + 1;
	}
	return text.length;
}

/** The end of a raw string, with its optional byte or C string prefix: `r"..."`, `br#"..."#`, `cr#"..."#`. */
function rawStringEnd(text: string, start: number): number | undefined {
	const match = /^[bc]?r(#*)"/.exec(text.slice(start, start + 260));
	if (match === null || IDENT.test(text[start - 1] ?? "")) return undefined;
	const close = `"${match[1] ?? ""}`;
	const end = text.indexOf(close, start + match[0].length);
	return end === -1 ? text.length : end + close.length;
}

function charEnd(text: string, start: number): number | undefined {
	if (text[start + 1] === "\\") {
		const end = text.indexOf("'", start + 3);
		return end === -1 ? undefined : end + 1;
	}
	const close = start + 1 + String.fromCodePoint(text.codePointAt(start + 1) ?? 0).length;
	return text[close] === "'" ? close + 1 : undefined;
}

function literalEnd(text: string, index: number): number | undefined {
	const pair = text.slice(index, index + 2);
	if (pair === "//") return lineCommentEnd(text, index);
	if (pair === "/*") return blockCommentEnd(text, index);
	if (text[index] === '"') return stringEnd(text, index);
	if (text[index] === "'") return charEnd(text, index);
	if ("rbc".includes(text[index] ?? " ")) return rawStringEnd(text, index);
	return undefined;
}

/** Rust source with comments, strings and char literals blanked out. Lengths and line breaks are kept. */
export function stripRust(text: string): string {
	let out = "";
	let index = 0;
	while (index < text.length) {
		const end = literalEnd(text, index);
		if (end === undefined) {
			out += text[index];
			index += 1;
		} else {
			out += text.slice(index, end).replace(/[^\n]/g, " ");
			index = end;
		}
	}
	return out;
}

export function lineOf(text: string, position: number): number {
	return text.slice(0, position).split("\n").length;
}

const OPEN = new Set(["(", "[", "{", "<"]);
const CLOSE = new Set([")", "]", "}", ">"]);

function isArrow(code: string, index: number): boolean {
	return code[index] === ">" && (code[index - 1] === "-" || code[index - 1] === "=");
}

/** Index just past the bracket that closes the one at `start`, counting only that bracket pair. */
function closingIndex(code: string, start: number, pair: string): number {
	let depth = 0;
	for (let index = start; index < code.length; index += 1) {
		if (code[index] === pair[0]) depth += 1;
		else if (code[index] === pair[1] && !isArrow(code, index)) depth -= 1;
		if (depth === 0) return index + 1;
	}
	return code.length;
}

function splitTopLevel(code: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = "";
	for (let index = 0; index < code.length; index += 1) {
		const char = code[index] ?? "";
		if (OPEN.has(char)) depth += 1;
		else if (CLOSE.has(char) && !isArrow(code, index)) depth -= 1;
		if (char === "," && depth === 0) {
			parts.push(current);
			current = "";
		} else current += char;
	}
	return [...parts, current].map((part) => part.trim()).filter((part) => part !== "");
}

function countParams(params: string): number {
	return splitTopLevel(params).filter((param) => !/^(&\s*('\w+\s+)?)?(mut\s+)?self\b/.test(param))
		.length;
}

const CONTROL = /\b(if|else|match|for|while|loop)\b|&&|\|\||[{}]/g;

interface RustCounter {
	total: number;
	pending: boolean;
	previous: string;
	stack: boolean[];
}

function step(state: RustCounter, token: string): void {
	if (token === "{") {
		state.stack.push(state.pending);
		state.pending = false;
	} else if (token === "}") {
		state.stack.pop();
	} else if (token === "&&" || token === "||") {
		state.total += 1;
	} else if (token === "else" || (token === "if" && state.previous === "else")) {
		state.total += token === "else" ? 1 : 0;
		state.pending = true;
	} else {
		state.total += 1 + state.stack.filter(Boolean).length;
		state.pending = true;
	}
	state.previous = token;
}

/** An approximation of cognitive complexity for a Rust function body. */
function rustComplexity(body: string): number {
	const state: RustCounter = { total: 0, pending: false, previous: "", stack: [] };
	for (const [token] of body.matchAll(CONTROL)) step(state, token);
	return state.total;
}

function paramsStart(code: string, nameEnd: number): number {
	const rest = code.slice(nameEnd);
	const generics = /^\s*</.exec(rest);
	const from =
		generics === null ? nameEnd : closingIndex(code, nameEnd + generics[0].length - 1, "<>");
	return code.indexOf("(", from);
}

const FN = /\bfn\s+([A-Za-z_][A-Za-z0-9_]*)/g;

/** A Rust function, with the line its body ends on. */
export interface RustFunction extends FunctionInfo {
	endLine: number;
}

export function rustFunctions(text: string): RustFunction[] {
	const code = stripRust(text);
	return [...code.matchAll(FN)].flatMap((match) => {
		const start = paramsStart(code, match.index + match[0].length);
		if (start === -1) return [];
		const paramsEnd = closingIndex(code, start, "()");
		const bodyStart = code.slice(paramsEnd).search(/[{;]/) + paramsEnd;
		if (bodyStart < paramsEnd || code[bodyStart] === ";") return [];
		const bodyEnd = closingIndex(code, bodyStart, "{}");
		return [
			{
				name: match[1] ?? "fn",
				line: lineOf(text, match.index),
				endLine: lineOf(text, bodyEnd),
				lines: text
					.slice(match.index, bodyEnd)
					.split("\n")
					.filter((line) => line.trim() !== "").length,
				params: countParams(code.slice(start + 1, paramsEnd - 1)),
				complexity: rustComplexity(code.slice(bodyStart + 1, bodyEnd - 1)),
			},
		];
	});
}
