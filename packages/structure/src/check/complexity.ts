import { ts } from "ts-morph";

const LOGICAL = new Set([
	ts.SyntaxKind.AmpersandAmpersandToken,
	ts.SyntaxKind.BarBarToken,
	ts.SyntaxKind.QuestionQuestionToken,
]);

export function isFunctionLike(node: ts.Node): node is ts.FunctionLikeDeclaration {
	return (
		ts.isFunctionDeclaration(node) ||
		ts.isFunctionExpression(node) ||
		ts.isArrowFunction(node) ||
		ts.isMethodDeclaration(node) ||
		ts.isConstructorDeclaration(node) ||
		ts.isGetAccessorDeclaration(node) ||
		ts.isSetAccessorDeclaration(node)
	);
}

function isNestingStructure(node: ts.Node): boolean {
	return (
		ts.isForStatement(node) ||
		ts.isForInStatement(node) ||
		ts.isForOfStatement(node) ||
		ts.isWhileStatement(node) ||
		ts.isDoStatement(node) ||
		ts.isSwitchStatement(node) ||
		ts.isCatchClause(node) ||
		ts.isConditionalExpression(node)
	);
}

function startsLogicalSequence(node: ts.Node): boolean {
	if (!ts.isBinaryExpression(node) || !LOGICAL.has(node.operatorToken.kind)) return false;
	const parent = node.parent;
	return !(ts.isBinaryExpression(parent) && parent.operatorToken.kind === node.operatorToken.kind);
}

function isLabelledJump(node: ts.Node): boolean {
	return (ts.isBreakStatement(node) || ts.isContinueStatement(node)) && node.label !== undefined;
}

class Counter {
	total = 0;

	visitChildren(node: ts.Node, nesting: number): void {
		ts.forEachChild(node, (child) => this.visit(child, nesting));
	}

	visitIf(node: ts.IfStatement, nesting: number, isElseIf: boolean): void {
		this.total += isElseIf ? 1 : 1 + nesting;
		this.visit(node.expression, nesting);
		this.visit(node.thenStatement, nesting + 1);
		const otherwise = node.elseStatement;
		if (otherwise === undefined) return;
		if (ts.isIfStatement(otherwise)) {
			this.visitIf(otherwise, nesting, true);
		} else {
			this.total += 1;
			this.visit(otherwise, nesting + 1);
		}
	}

	visit(node: ts.Node, nesting: number): void {
		if (ts.isIfStatement(node)) {
			this.visitIf(node, nesting, false);
		} else if (isFunctionLike(node)) {
			this.visitChildren(node, nesting + 1);
		} else if (isNestingStructure(node)) {
			this.total += 1 + nesting;
			this.visitChildren(node, nesting + 1);
		} else {
			if (startsLogicalSequence(node) || isLabelledJump(node)) this.total += 1;
			this.visitChildren(node, nesting);
		}
	}
}

/** Cognitive complexity of one function, in the style Biome and SonarSource use. */
export function cognitiveComplexity(fn: ts.FunctionLikeDeclaration): number {
	const counter = new Counter();
	counter.visitChildren(fn, 0);
	return counter.total;
}
