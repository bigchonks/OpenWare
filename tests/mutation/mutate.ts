import { ts } from "ts-morph";

// The small bugs of one TypeScript file, and the file with each of them behind a switch. For
// example `a < b` becomes `(__m(17) ? a <= b : a < b)`: with bug 17 on the comparison is wrong, and
// with it off the code does what it did, evaluating each part once and in the same order.
//
// A bug's own text holds no switches, as only one bug is on at a time. The result has only types
// that Node can strip, because everything added is plain JavaScript.

/** One small bug: `text` in place of the source between `start` and `end`. */
export interface Edit {
	kind: string;
	start: number;
	end: number;
	text: string;
}

interface Found {
	kind: string;
	target: ts.Node;
	text: string;
}

type Rule = (node: ts.Node) => Found[];

const K = ts.SyntaxKind;

const REVERSED = new Map<ts.SyntaxKind, string>([
	[K.LessThanToken, ">="],
	[K.LessThanEqualsToken, ">"],
	[K.GreaterThanToken, "<="],
	[K.GreaterThanEqualsToken, "<"],
	[K.EqualsEqualsEqualsToken, "!=="],
	[K.ExclamationEqualsEqualsToken, "==="],
	[K.EqualsEqualsToken, "!="],
	[K.ExclamationEqualsToken, "=="],
]);
const BOUNDARY = new Map<ts.SyntaxKind, string>([
	[K.LessThanToken, "<="],
	[K.LessThanEqualsToken, "<"],
	[K.GreaterThanToken, ">="],
	[K.GreaterThanEqualsToken, ">"],
]);
const ARITHMETIC = new Map<ts.SyntaxKind, string>([
	[K.PlusToken, "-"],
	[K.MinusToken, "+"],
	[K.AsteriskToken, "/"],
	[K.SlashToken, "*"],
	[K.PercentToken, "*"],
	[K.PlusEqualsToken, "-="],
	[K.MinusEqualsToken, "+="],
	[K.AsteriskEqualsToken, "/="],
	[K.SlashEqualsToken, "*="],
]);

function unwrapped(node: ts.Node): ts.Node {
	return ts.isParenthesizedExpression(node) ? unwrapped(node.expression) : node;
}

/** `node`'s text with `operator` in place of its own. */
function withOperator(node: ts.BinaryExpression, operator: string): string {
	const source = node.getSourceFile().text;
	const { left, operatorToken, right } = node;
	const before = source.slice(left.end, operatorToken.getStart());
	const after = source.slice(operatorToken.end, right.getStart());
	return `${left.getText()}${before}${operator}${after}${right.getText()}`;
}

function swapped(node: ts.Node, kind: string, by: Map<ts.SyntaxKind, string>): Found[] {
	if (!ts.isBinaryExpression(node)) return [];
	const operator = by.get(node.operatorToken.kind);
	return operator === undefined ? [] : [{ kind, target: node, text: withOperator(node, operator) }];
}

/** Whether `node` picks the smaller or larger of the two values it compares, where the boundary makes no difference. */
function picksOne(node: ts.BinaryExpression): boolean {
	const { parent } = node;
	if (!ts.isConditionalExpression(parent) || parent.condition !== node) return false;
	const compared = [node.left.getText(), node.right.getText()].sort();
	const given = [parent.whenTrue.getText(), parent.whenFalse.getText()].sort();
	return compared.every((text, index) => text === given[index]);
}

const boundary: Rule = (node) =>
	ts.isBinaryExpression(node) && picksOne(node)
		? []
		: swapped(node, "comparison off at the boundary", BOUNDARY);

const reversed: Rule = (node) => swapped(node, "comparison reversed", REVERSED);

/** Whether `node` is plainly text, so a plus beside it joins text rather than adds numbers. */
function isText(node: ts.Node): boolean {
	const inner = unwrapped(node);
	if (ts.isStringLiteralLike(inner) || ts.isTemplateExpression(inner)) return true;
	return (
		ts.isBinaryExpression(inner) &&
		inner.operatorToken.kind === K.PlusToken &&
		(isText(inner.left) || isText(inner.right))
	);
}

const arithmetic: Rule = (node) =>
	ts.isBinaryExpression(node) && (isText(node.left) || isText(node.right))
		? []
		: swapped(node, "arithmetic swapped", ARITHMETIC);

/** `a || b` with `&&`, or the reverse. A part that is itself an `||` needs brackets beside `&&`. */
const logic: Rule = (node) => {
	if (!ts.isBinaryExpression(node)) return [];
	const { left, operatorToken, right } = node;
	const isOr = operatorToken.kind === K.BarBarToken;
	if (!isOr && operatorToken.kind !== K.AmpersandAmpersandToken) return [];
	const part = (side: ts.Expression) =>
		isOr && ts.isBinaryExpression(side) && side.operatorToken.kind === K.BarBarToken
			? `(${side.getText()})`
			: side.getText();
	const text = `${part(left)} ${isOr ? "&&" : "||"} ${part(right)}`;
	return [{ kind: "and and or swapped", target: node, text }];
};

function isNothing(node: ts.Node): boolean {
	const inner = unwrapped(node);
	return inner.kind === K.NullKeyword || (ts.isIdentifier(inner) && inner.text === "undefined");
}

const fallback: Rule = (node) => {
	if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== K.QuestionQuestionToken)
		return [];
	const always = { kind: "fallback always used", target: node, text: node.right.getText() };
	if (isNothing(node.right)) return [always];
	return [{ kind: "fallback dropped", target: node, text: node.left.getText() }, always];
};

function isBoolean(node: ts.Node): boolean {
	const { kind } = unwrapped(node);
	return kind === K.TrueKeyword || kind === K.FalseKeyword;
}

/** A condition that always holds or never does. A loop is only given the second: the first would never end. */
const condition: Rule = (node) => {
	const branch = ts.isIfStatement(node) ? node.expression : undefined;
	const choice = ts.isConditionalExpression(node) ? node.condition : branch;
	const loop = ts.isWhileStatement(node) || ts.isDoStatement(node) ? node.expression : undefined;
	const target = choice ?? loop ?? (ts.isForStatement(node) ? node.condition : undefined);
	if (target === undefined || isBoolean(target)) return [];
	const never = { kind: "condition never holds", target, text: "false" };
	return choice === undefined
		? [never]
		: [{ kind: "condition always holds", target, text: "true" }, never];
};

const boolean: Rule = (node) => {
	if (node.kind !== K.TrueKeyword && node.kind !== K.FalseKeyword) return [];
	const text = node.kind === K.TrueKeyword ? "false" : "true";
	return [{ kind: "true and false swapped", target: node, text }];
};

const unary: Rule = (node) => {
	if (!ts.isPrefixUnaryExpression(node)) return [];
	if (node.operator !== K.MinusToken && node.operator !== K.ExclamationToken) return [];
	const kind = node.operator === K.MinusToken ? "minus sign dropped" : "not dropped";
	return [{ kind, target: node, text: node.operand.getText() }];
};

const number: Rule = (node) => {
	if (!ts.isNumericLiteral(node)) return [];
	const value = Number(node.text);
	const text = String(value + 1);
	return value + 1 === value ? [] : [{ kind: "number off by one", target: node, text }];
};

/** `return value` that returns nothing. False, null and undefined are too close to nothing to try. */
const returned: Rule = (node) => {
	const value = ts.isReturnStatement(node)
		? node.expression
		: ts.isArrowFunction(node) && !ts.isBlock(node.body)
			? node.body
			: undefined;
	if (value === undefined || isNothing(value) || isBoolean(value)) return [];
	return [{ kind: "returned value dropped", target: value, text: "undefined" }];
};

/** Whether a statement of `expression` alone does something: a call, an assignment, a count or a delete. */
function acts(expression: ts.Expression): boolean {
	const inner = unwrapped(expression);
	if (ts.isAwaitExpression(inner) || ts.isVoidExpression(inner)) return acts(inner.expression);
	if (ts.isCallExpression(inner)) return inner.expression.kind !== K.SuperKeyword;
	if (ts.isBinaryExpression(inner)) {
		const { kind } = inner.operatorToken;
		return kind >= K.FirstAssignment && kind <= K.LastAssignment;
	}
	return (
		ts.isDeleteExpression(inner) ||
		ts.isPostfixUnaryExpression(inner) ||
		(ts.isPrefixUnaryExpression(inner) &&
			(inner.operator === K.PlusPlusToken || inner.operator === K.MinusMinusToken))
	);
}

const statement: Rule = (node) =>
	ts.isExpressionStatement(node) && acts(node.expression)
		? [{ kind: "statement skipped", target: node, text: "" }]
		: [];

const RULES: readonly Rule[] = [
	boundary,
	reversed,
	arithmetic,
	logic,
	fallback,
	condition,
	boolean,
	unary,
	number,
	returned,
	statement,
];

/** The names a file imports from the tool's text.ts, whose calls only make words to show. */
function textNames(file: ts.SourceFile): Set<string> {
	const names = file.statements.flatMap((each) => {
		if (!ts.isImportDeclaration(each) || !ts.isStringLiteral(each.moduleSpecifier)) return [];
		const bindings = each.importClause?.namedBindings;
		const isText = /(^|\/)text\.ts$/.test(each.moduleSpecifier.text);
		return isText && bindings !== undefined && ts.isNamedImports(bindings)
			? bindings.elements.map((element) => element.name.text)
			: [];
	});
	return new Set(names);
}

/** Whether a call or `new` only makes a message or writes to the log. */
function isMessage(node: ts.Node, texts: Set<string>): boolean {
	if (!ts.isCallExpression(node) && !ts.isNewExpression(node)) return false;
	const called = node.expression;
	if (ts.isNewExpression(node)) return called.getText().endsWith("Error");
	if (ts.isIdentifier(called)) return texts.has(called.text);
	return ts.isPropertyAccessExpression(called) && called.expression.getText() === "console";
}

/** Whether a number names a property, as in `{ 0: first }`, where no expression can stand. */
function isName(node: ts.NumericLiteral): boolean {
	const { parent } = node;
	if (ts.isBindingElement(parent)) return parent.propertyName === node;
	return "name" in parent && parent.name === node;
}

/** Whether `node` holds nothing a test should notice: types, imports, messages, logging and the names of properties. */
function isOutOfScope(node: ts.Node, texts: Set<string>): boolean {
	if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
		return true;
	}
	if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return true;
	if (ts.isThrowStatement(node)) return true;
	if (ts.isExpressionStatement(node)) return isMessage(node.expression, texts);
	const { parent } = node;
	if (ts.isForStatement(parent) && parent.incrementor === node) return true;
	if (ts.isNumericLiteral(node) && isName(node)) return true;
	return isMessage(node, texts);
}

/** Every small bug of the file, in the order of the source, a bug around another one first. */
export function edits(file: ts.SourceFile): Edit[] {
	const texts = textNames(file);
	const found: Edit[] = [];
	const visit = (node: ts.Node): void => {
		if (isOutOfScope(node, texts)) return;
		for (const { kind, target, text } of RULES.flatMap((rule) => rule(node))) {
			found.push({ kind, start: target.getStart(), end: target.end, text });
		}
		ts.forEachChild(node, visit);
	};
	ts.forEachChild(file, visit);
	return found.sort((a, b) => a.start - b.start || b.end - a.end);
}

export function parsed(name: string, source: string): ts.SourceFile {
	return ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
}

/** The name of the function that asks whether a bug is on. */
export const SWITCH = "__m";

type Numbered = Edit & { readonly id: number };

/** How a language writes its switches. */
export interface Switches {
	/** The expression `inner`, or with one of `bugs` on, which all replace exactly it, that bug's text. */
	instead(inner: string, bugs: readonly Numbered[]): string;
	/** The statement `inner`, skipped with bug `id` on. */
	unless(inner: string, id: number): string;
}

const TYPESCRIPT: Switches = {
	instead(inner, bugs) {
		const cases = bugs.map(({ id, text }) => `${SWITCH}(${id}) ? ${text} : `);
		return `(${cases.join("")}${inner})`;
	},
	unless: (inner, id) => `{ if (!${SWITCH}(${id})) { ${inner} } }`,
};

/** `source` with every one of its bugs, which come in the order `edits` gives, behind its switch. */
export function instrumented(
	source: string,
	bugs: readonly Numbered[],
	{ instead, unless }: Switches = TYPESCRIPT,
): string {
	let next = 0;
	const between = (from: number, to: number): string => {
		let out = "";
		let at = from;
		for (let bug = bugs[next]; bug !== undefined && bug.end <= to; bug = bugs[next]) {
			const { start, end, text, id } = bug;
			const first = next++;
			out += source.slice(at, start);
			if (text === "") {
				out += unless(between(start, end), id);
			} else {
				while (bugs[next]?.start === start && bugs[next]?.end === end) next += 1;
				const here = bugs.slice(first, next);
				out += instead(between(start, end), here);
			}
			at = end;
		}
		return out + source.slice(at, to);
	};
	return between(0, source.length);
}
