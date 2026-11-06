export interface Declaration {
	/** Lower case, except custom properties, which keep their case. */
	property: string;
	value: string;
	/** Offset of the value in the scanned text. */
	offset: number;
}

export type TokenKind =
	| "string"
	| "url"
	| "hash"
	| "percentage"
	| "dimension"
	| "number"
	| "function"
	| "ident"
	| "delim";

export interface ValueToken {
	kind: TokenKind;
	/** Functions include the opening parenthesis: `rgb(`. */
	text: string;
	offset: number;
}

const NUMBER = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;
const NAME = String.raw`(?:-?-?[a-z_\u0080-￿]|\\.)(?:[\w\u0080-￿-]|\\.)*`;

const PATTERNS: [TokenKind | "space", RegExp][] = [
	["space", /\s+/y],
	["string", /"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?/y],
	["url", /url\(\s*[^\s"'()][^)]*\)/iy],
	["hash", /#(?:[\w\u0080-￿-]|\\.)+/y],
	["percentage", new RegExp(`${NUMBER}%`, "iy")],
	["dimension", new RegExp(`${NUMBER}${NAME}`, "iy")],
	["number", new RegExp(NUMBER, "iy")],
	["function", new RegExp(`${NAME}\\(`, "iy")],
	["ident", new RegExp(NAME, "iy")],
];

function isQuote(char: string | undefined): boolean {
	return char === '"' || char === "'";
}

/** The offset just after the string that starts at `start`. Strings end at a line break, like in CSS. */
function stringEnd(text: string, start: number): number {
	const quote = text[start];
	let index = start + 1;
	while (index < text.length && text[index] !== quote && text[index] !== "\n") {
		index += text[index] === "\\" ? 2 : 1;
	}
	return Math.min(index + 1, text.length);
}

/** Replaces comments with spaces and keeps strings and line breaks, so offsets stay the same. */
export function blankComments(text: string): string {
	let out = "";
	let index = 0;
	while (index < text.length) {
		let stop = index + 1;
		if (text.startsWith("/*", index)) {
			const end = text.indexOf("*/", index + 2);
			stop = end === -1 ? text.length : end + 2;
			out += text.slice(index, stop).replace(/[^\n]/g, " ");
		} else {
			if (isQuote(text[index])) stop = stringEnd(text, index);
			out += text.slice(index, stop);
		}
		index = stop;
	}
	return out;
}

interface Segment {
	start: number;
	end: number;
	/** Brace depth the segment sits at. */
	depth: number;
	/** `{` for a selector or an at-rule prelude, `;`, `}` or the end of the text for a declaration. */
	terminator: string;
}

const DEPTH_CHANGE: Record<string, number> = { "{": 1, "}": -1, ";": 0 };
const PAREN_CHANGE: Record<string, number> = { "(": 1, ")": -1 };

/**
 * Splits text at `{`, `}` and `;` outside strings and parentheses. A stray `}` never takes the
 * depth below `floor`, so the rules after it are still read, as a browser reads them.
 */
function segments(text: string, floor: number): Segment[] {
	const found: Segment[] = [];
	let depth = floor;
	let parens = 0;
	let start = 0;
	for (let index = 0; index < text.length; index += 1) {
		const char = text[index] ?? "";
		const change = parens === 0 ? DEPTH_CHANGE[char] : undefined;
		if (isQuote(char)) index = stringEnd(text, index) - 1;
		else if (change !== undefined) {
			found.push({ start, end: index, depth, terminator: char });
			depth = Math.max(floor, depth + change);
			start = index + 1;
		} else parens = Math.max(0, parens + (PAREN_CHANGE[char] ?? 0));
	}
	found.push({ start, end: text.length, depth, terminator: "" });
	return found;
}

const PROPERTY = /^\s*(-?-?[a-zA-Z_][\w-]*)\s*:/;

function toDeclaration(text: string, segment: Segment): Declaration | undefined {
	if (segment.terminator === "{" || segment.depth === 0) return undefined;
	const body = text.slice(segment.start, segment.end);
	const match = PROPERTY.exec(body);
	if (match === null) return undefined;
	const name = match[1] ?? "";
	return {
		property: name.startsWith("--") ? name : name.toLowerCase(),
		value: body.slice(match[0].length),
		offset: segment.start + match[0].length,
	};
}

/**
 * The declarations of a stylesheet, or of the contents of a `style` attribute when `inline` is
 * set. Comments are skipped; strings and `url()` values stay inside their declaration.
 */
export function cssDeclarations(text: string, inline = false): Declaration[] {
	const clean = blankComments(text);
	return segments(clean, inline ? 1 : 0).flatMap((segment) => {
		const declaration = toDeclaration(clean, segment);
		return declaration === undefined ? [] : [declaration];
	});
}

function nextToken(value: string, offset: number): { kind: TokenKind | "space"; text: string } {
	for (const [kind, pattern] of PATTERNS) {
		pattern.lastIndex = offset;
		const match = pattern.exec(value);
		if (match !== null && match[0] !== "") return { kind, text: match[0] };
	}
	return { kind: "delim", text: value[offset] ?? "" };
}

const LEADING_NUMBER = new RegExp(`^${NUMBER}`, "i");

/** `1.5em` -> `em`. */
export function unitOf(dimension: string): string {
	return dimension.replace(LEADING_NUMBER, "").toLowerCase();
}

/** Splits a declaration value into CSS tokens, without whitespace. */
export function tokenizeValue(value: string): ValueToken[] {
	const tokens: ValueToken[] = [];
	let offset = 0;
	while (offset < value.length) {
		const { kind, text } = nextToken(value, offset);
		if (kind !== "space") tokens.push({ kind, text, offset });
		offset += text.length;
	}
	return tokens;
}
