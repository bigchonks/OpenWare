import {
	type AsExpression,
	type JsxAttribute,
	Node,
	type ObjectLiteralExpression,
	type ParenthesizedExpression,
	type PropertyName,
	type SatisfiesExpression,
	type SourceFile,
	SyntaxKind,
	type TemplateExpression,
} from "ts-morph";
import { cssDeclarations } from "./css.ts";
import { DYNAMIC } from "./style-values.ts";

export interface InlineDeclaration {
	property: string;
	value: string;
	line: number;
}

const BRANCHING = new Set([
	SyntaxKind.BarBarToken,
	SyntaxKind.QuestionQuestionToken,
	SyntaxKind.AmpersandAmpersandToken,
]);

function templateText(node: TemplateExpression): string {
	const spans = node.getTemplateSpans().map((span) => span.getLiteral().getLiteralText());
	return [node.getHead().getLiteralText(), ...spans].join(DYNAMIC);
}

type Wrapper = ParenthesizedExpression | AsExpression | SatisfiesExpression;

function isWrapper(node: Node): node is Wrapper {
	return (
		Node.isParenthesizedExpression(node) ||
		Node.isAsExpression(node) ||
		Node.isSatisfiesExpression(node)
	);
}

/** The string literals an expression can evaluate to. Values computed in other ways are skipped. */
function literals(node: Node): string[] {
	if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) {
		return [node.getLiteralValue()];
	}
	if (Node.isTemplateExpression(node)) return [templateText(node)];
	if (isWrapper(node)) return literals(node.getExpression());
	if (Node.isConditionalExpression(node)) {
		return [...literals(node.getWhenTrue()), ...literals(node.getWhenFalse())];
	}
	if (Node.isBinaryExpression(node) && BRANCHING.has(node.getOperatorToken().getKind())) {
		return [...literals(node.getLeft()), ...literals(node.getRight())];
	}
	return [];
}

function propertyName(node: PropertyName): string | undefined {
	if (Node.isIdentifier(node)) return node.getText();
	if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) {
		return node.getLiteralValue();
	}
	return undefined;
}

/** `fontSize` -> `font-size`. Custom properties keep their case. */
function cssName(name: string): string {
	if (name.startsWith("--")) return name;
	return name.replace(/[A-Z]/g, (letter) => `-${letter}`).toLowerCase();
}

function fromObject(object: ObjectLiteralExpression): InlineDeclaration[] {
	return object.getProperties().flatMap((property) => {
		if (!Node.isPropertyAssignment(property)) return [];
		const name = propertyName(property.getNameNode());
		const initializer = property.getInitializer();
		if (name === undefined || initializer === undefined) return [];
		const line = property.getStartLineNumber();
		return literals(initializer).map((value) => ({ property: cssName(name), value, line }));
	});
}

function fromCss(text: string, line: number): InlineDeclaration[] {
	return cssDeclarations(text, true).map(({ property, value }) => ({ property, value, line }));
}

/** Declarations in the object literals and strings an expression can evaluate to. */
function fromExpression(node: Node, line: number): InlineDeclaration[] {
	if (isWrapper(node)) return fromExpression(node.getExpression(), line);
	if (Node.isConditionalExpression(node)) {
		return [
			...fromExpression(node.getWhenTrue(), line),
			...fromExpression(node.getWhenFalse(), line),
		];
	}
	if (Node.isBinaryExpression(node) && BRANCHING.has(node.getOperatorToken().getKind())) {
		return [...fromExpression(node.getLeft(), line), ...fromExpression(node.getRight(), line)];
	}
	if (Node.isObjectLiteralExpression(node)) return fromObject(node);
	return literals(node).flatMap((text) => fromCss(text, line));
}

/** SVG presentation attributes that hold a colour, as `fill` does in `<path fill="currentColor" />`. */
const COLOR_ATTRIBUTES = new Set([
	"fill",
	"stroke",
	"color",
	"stop-color",
	"flood-color",
	"lighting-color",
]);

function isIntrinsic(attribute: JsxAttribute): boolean {
	const element = attribute.getParent().getParent();
	const isElement = Node.isJsxOpeningElement(element) || Node.isJsxSelfClosingElement(element);
	return isElement && /^[a-z]/.test(element.getTagNameNode().getText());
}

/** The string literals an attribute can hold, as `fill="red"` or `fill={on ? "red" : "none"}`. */
function attributeLiterals(attribute: JsxAttribute): string[] {
	const initializer = attribute.getInitializer();
	if (initializer === undefined) return [];
	if (Node.isStringLiteral(initializer)) return [initializer.getLiteralValue()];
	const expression = Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
	return expression === undefined ? [] : literals(expression);
}

function fromAttribute(attribute: JsxAttribute): InlineDeclaration[] {
	const name = attribute.getNameNode().getText().replace(/^\w+:/, "");
	const initializer = attribute.getInitializer();
	const line = attribute.getStartLineNumber();
	if (name === "style" && initializer !== undefined) {
		if (Node.isStringLiteral(initializer)) return fromCss(initializer.getLiteralValue(), line);
		const expression = Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
		return expression === undefined ? [] : fromExpression(expression, line);
	}
	const property = cssName(name);
	if (!COLOR_ATTRIBUTES.has(property) || !isIntrinsic(attribute)) return [];
	return attributeLiterals(attribute).map((value) => ({ property, value, line }));
}

/**
 * Declarations in the literal parts of every JSX `style` attribute, strings and object literals,
 * and in the colour attributes of elements, such as `fill` and `stroke` in an inline SVG.
 */
export function inlineStyles(source: SourceFile): InlineDeclaration[] {
	return source.getDescendantsOfKind(SyntaxKind.JsxAttribute).flatMap(fromAttribute);
}
