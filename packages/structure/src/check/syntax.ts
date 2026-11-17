import {
	type AsExpression,
	type Node,
	type NonNullExpression,
	type ParenthesizedExpression,
	type SatisfiesExpression,
	type TypeAssertion,
	ts,
} from "ts-morph";

type Wrapper =
	| ParenthesizedExpression
	| AsExpression
	| SatisfiesExpression
	| NonNullExpression
	| TypeAssertion;

function isTypeWrapper(node: ts.Node): node is ts.Expression & { expression: ts.Expression } {
	return (
		ts.isParenthesizedExpression(node) ||
		ts.isAsExpression(node) ||
		ts.isSatisfiesExpression(node) ||
		ts.isNonNullExpression(node) ||
		ts.isTypeAssertionExpression(node)
	);
}

/**
 * `(x)`, `x as T`, `x satisfies T`, `x!` and `<T>x` are still `x`: the build strips the types and
 * the parentheses before it reads the code.
 */
export function unwrap(node: ts.Node): ts.Node {
	let inner = node;
	while (isTypeWrapper(inner)) inner = inner.expression;
	return inner;
}

export function isWrapper(node: Node): node is Wrapper {
	return isTypeWrapper(node.compilerNode);
}

/** `unwrap` for a ts-morph node. */
export function unwrapNode(node: Node): Node {
	let inner = node;
	while (isWrapper(inner)) inner = inner.getExpression();
	return inner;
}

/** The text of a string literal or of a template without `${}`, wrapped or not. */
export function literalText(node: ts.Node | undefined): string | undefined {
	const inner = node === undefined ? undefined : unwrap(node);
	return inner !== undefined && ts.isStringLiteralLike(inner) ? inner.text : undefined;
}

function isImportMetaUrl(node: ts.Node | undefined): boolean {
	const member = node === undefined ? undefined : unwrap(node);
	if (member === undefined || !ts.isPropertyAccessExpression(member)) return false;
	const object = unwrap(member.expression);
	return (
		member.name.text === "url" &&
		ts.isMetaProperty(object) &&
		object.keywordToken === ts.SyntaxKind.ImportKeyword
	);
}

export interface BuildUrl {
	/** The path, when it is a string literal or a template without `${}`. */
	path: string | undefined;
}

/**
 * Reads `new URL(path, import.meta.url)`, which the build resolves and bundles as it does an
 * import. The build matches the code after the types are stripped, so wrappers do not hide it.
 */
export function buildUrl(call: ts.NewExpression): BuildUrl | undefined {
	const [target, base] = call.arguments ?? [];
	const callee = unwrap(call.expression);
	const isUrl = ts.isIdentifier(callee) && callee.text === "URL";
	return isUrl && isImportMetaUrl(base) ? { path: literalText(target) } : undefined;
}
