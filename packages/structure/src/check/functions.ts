import { ts } from "ts-morph";
import { isFunctionLike } from "./complexity.ts";

export function functionName(node: ts.FunctionLikeDeclaration): string {
	if (node.name !== undefined) return node.name.getText();
	if (ts.isConstructorDeclaration(node)) return "constructor";
	const parent = node.parent;
	if (
		(ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) &&
		parent.name !== undefined
	) {
		return parent.name.getText();
	}
	return "anonymous function";
}

/** Every function, method and arrow function with a body, outer functions first. */
export function functionsWithBody(source: ts.SourceFile): ts.FunctionLikeDeclaration[] {
	const found: ts.FunctionLikeDeclaration[] = [];
	const visit = (node: ts.Node): void => {
		if (isFunctionLike(node) && node.body !== undefined) found.push(node);
		ts.forEachChild(node, visit);
	};
	visit(source);
	return found;
}
