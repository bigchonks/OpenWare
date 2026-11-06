import {
	type AsExpression,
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

/** Declarations in the literal parts of every JSX `style` attribute: strings and object literals. */
export function inlineStyles(source: SourceFile): InlineDeclaration[] {
	return source.getDescendantsOfKind(SyntaxKind.JsxAttribute).flatMap((attribute) => {
		const initializer = attribute.getInitializer();
		if (attribute.getNameNode().getText() !== "style" || initializer === undefined) return [];
		const line = attribute.getStartLineNumber();
		if (Node.isStringLiteral(initializer)) return fromCss(initializer.getLiteralValue(), line);
		const expression = Node.isJsxExpression(initializer) ? initializer.getExpression() : undefined;
		return expression === undefined ? [] : fromExpression(expression, line);
	});
}
