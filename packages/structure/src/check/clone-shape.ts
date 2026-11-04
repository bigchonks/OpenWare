import { ts } from "ts-morph";

const IDENTIFIER = "$";
const LITERAL = "#";
const GRAM = 5;

const LITERALS = new Set([
	ts.SyntaxKind.StringLiteral,
	ts.SyntaxKind.NumericLiteral,
	ts.SyntaxKind.BigIntLiteral,
	ts.SyntaxKind.NoSubstitutionTemplateLiteral,
	ts.SyntaxKind.RegularExpressionLiteral,
	ts.SyntaxKind.TemplateHead,
	ts.SyntaxKind.TemplateMiddle,
	ts.SyntaxKind.TemplateTail,
	ts.SyntaxKind.TrueKeyword,
	ts.SyntaxKind.FalseKeyword,
]);

function isJsDoc(node: ts.Node): boolean {
	return node.kind >= ts.SyntaxKind.FirstJSDocNode && node.kind <= ts.SyntaxKind.LastJSDocNode;
}

function isJsxName(node: ts.Node): boolean {
	const parent = node.parent;
	if (ts.isJsxAttribute(parent)) return parent.name === node;
	return (
		(ts.isJsxOpeningElement(parent) ||
			ts.isJsxClosingElement(parent) ||
			ts.isJsxSelfClosingElement(parent)) &&
		parent.tagName === node
	);
}

function tokenOf(node: ts.Node): string | undefined {
	if (ts.isJsxText(node)) return node.containsOnlyTriviaWhiteSpaces ? undefined : LITERAL;
	if (LITERALS.has(node.kind)) return LITERAL;
	if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
		return isJsxName(node) ? node.text : IDENTIFIER;
	}
	return String(node.kind);
}

/**
 * The tokens of a function body with every identifier and literal replaced by a placeholder, so
 * renamed copies look the same. JSX tag and attribute names are kept, because they are markup.
 */
export function normalizedTokens(body: ts.Node, source: ts.SourceFile): string[] {
	const tokens: string[] = [];
	const visit = (node: ts.Node): void => {
		if (isJsDoc(node)) return;
		const children = node.getChildren(source);
		if (children.length > 0) {
			for (const child of children) visit(child);
			return;
		}
		const token = tokenOf(node);
		if (token !== undefined) tokens.push(token);
	};
	visit(body);
	return tokens;
}

/** Every run of five consecutive tokens. */
export function tokenGrams(tokens: string[]): Set<string> {
	const grams = new Set<string>();
	for (let index = 0; index + GRAM <= tokens.length; index += 1) {
		grams.add(tokens.slice(index, index + GRAM).join(" "));
	}
	return grams;
}

/** Jaccard similarity of two sets: shared items divided by all items. */
export function jaccard(a: Set<string>, b: Set<string>): number {
	let shared = 0;
	for (const item of a) if (b.has(item)) shared += 1;
	const total = a.size + b.size - shared;
	return total === 0 ? 1 : shared / total;
}
