import { type SourceFile, ts } from "ts-morph";
import { lineOf } from "../check/rust-source.ts";
import { code, type Finding, finding } from "../check/types.ts";

const MAX_LINE = 400;
const MAX_LITERAL = 256;
const MAX_ESCAPES = 20;
const ESCAPE = /\\(?:x[0-9A-Fa-f]{2}|u[0-9A-Fa-f]{4}|u\{[0-9A-Fa-f]+\})/g;
const ENCODED = [/^[A-Za-z0-9+/]+={0,2}$/, /^[A-Za-z0-9_-]+={0,2}$/, /^(?:0x)?[0-9A-Fa-f]+$/];

/** Lines over 400 characters. Minified or packed code hides what it does. */
export function longLineFindings(path: string, text: string): Finding[] {
	return text
		.split("\n")
		.flatMap((line, index) =>
			line.length <= MAX_LINE
				? []
				: [
						finding(
							"security:long-line",
							path,
							`Line ${index + 1} has ${line.length} characters; the limit is ${MAX_LINE}. Write readable source: format the file with \`pnpm format\` and split long data into named parts.`,
							index + 1,
						),
					],
		);
}

/** More than 20 `\x` or `\u` escapes in one file. */
export function escapeFindings(path: string, text: string): Finding[] {
	const escapes = [...text.matchAll(ESCAPE)];
	const first = escapes[0];
	if (escapes.length <= MAX_ESCAPES || first === undefined) return [];
	return [
		finding(
			"security:escapes",
			path,
			`This file has ${escapes.length} ${code("\\x")} or ${code("\\u")} escapes; the limit is ${MAX_ESCAPES}. Write the characters directly.`,
			lineOf(text, first.index),
		),
	];
}

function literalText(node: ts.Node): string | undefined {
	if (
		ts.isStringLiteral(node) ||
		ts.isNoSubstitutionTemplateLiteral(node) ||
		ts.isTemplateLiteralToken(node)
	) {
		return node.text;
	}
	return undefined;
}

function looksEncoded(text: string): boolean {
	const compact = text.replace(/[\r\n]/g, "");
	return compact.length > MAX_LITERAL && ENCODED.some((pattern) => pattern.test(compact));
}

/** String and template literals over 256 characters that look like base64 or hex. */
export function encodedLiteralFindings(path: string, source: SourceFile): Finding[] {
	const compiled = source.compilerNode;
	const found: Finding[] = [];
	const visit = (node: ts.Node): void => {
		const text = literalText(node);
		if (text !== undefined && looksEncoded(text)) {
			const line = compiled.getLineAndCharacterOfPosition(node.getStart(compiled)).line + 1;
			const message = `This ${text.length}-character string looks like base64 or hex data, which hides what it holds. Keep code and data readable: build the data in code, or let the user open a file through \`openware.files.open\`.`;
			found.push(finding("security:encoded-string", path, message, line));
		}
		ts.forEachChild(node, visit);
	};
	visit(compiled);
	return found;
}
