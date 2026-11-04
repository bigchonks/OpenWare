import { type Identifier, ts } from "ts-morph";

function isNameOnly(node: ts.Identifier): boolean {
	const parent = node.parent;
	if (ts.isShorthandPropertyAssignment(parent)) return false;
	if (ts.isQualifiedName(parent)) return parent.right === node;
	if ("name" in parent && parent.name === node) return true;
	return "propertyName" in parent && parent.propertyName === node;
}

function inTypePosition(node: ts.Node): boolean {
	for (let current = node.parent; current !== undefined; current = current.parent) {
		if (ts.isTypeNode(current) && !ts.isExpressionWithTypeArguments(current)) return true;
		if (ts.isStatement(current)) return false;
	}
	return false;
}

/** True when the identifier refers to a global rather than to something declared in the file. */
export function isGlobalReference(identifier: Identifier): boolean {
	const node = identifier.compilerNode;
	if (isNameOnly(node) || inTypePosition(node)) return false;
	const source = identifier.getSourceFile();
	const declarations = identifier.getSymbol()?.getDeclarations() ?? [];
	return !declarations.some((declaration) => declaration.getSourceFile() === source);
}
