import { ts } from "ts-morph";
import { isFunctionLike } from "../check/complexity.ts";

const BRANCHES = new Set([
	ts.SyntaxKind.IfStatement,
	ts.SyntaxKind.ForStatement,
	ts.SyntaxKind.ForInStatement,
	ts.SyntaxKind.ForOfStatement,
	ts.SyntaxKind.WhileStatement,
	ts.SyntaxKind.DoStatement,
	ts.SyntaxKind.CaseClause,
	ts.SyntaxKind.CatchClause,
	ts.SyntaxKind.ConditionalExpression,
]);

const LOGICAL = new Set([
	ts.SyntaxKind.AmpersandAmpersandToken,
	ts.SyntaxKind.BarBarToken,
	ts.SyntaxKind.QuestionQuestionToken,
	ts.SyntaxKind.AmpersandAmpersandEqualsToken,
	ts.SyntaxKind.BarBarEqualsToken,
	ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

/** Cyclomatic complexity of one function: 1 plus each branch and logical operator. Nested functions count on their own. */
export function cyclomaticComplexity(fn: ts.FunctionLikeDeclaration): number {
	let total = 1;
	const visit = (node: ts.Node): void => {
		if (isFunctionLike(node)) return;
		if (BRANCHES.has(node.kind)) total += 1;
		if (ts.isBinaryExpression(node) && LOGICAL.has(node.operatorToken.kind)) total += 1;
		ts.forEachChild(node, visit);
	};
	ts.forEachChild(fn, visit);
	return total;
}
