import { type Identifier, Node, ts } from "ts-morph";

function isJsxTagName(node: ts.Identifier): boolean {
	const parent = node.parent;
	return (
		(ts.isJsxOpeningElement(parent) ||
			ts.isJsxSelfClosingElement(parent) ||
			ts.isJsxClosingElement(parent)) &&
		parent.tagName === node &&
		/^[a-z]/.test(node.text)
	);
}

function isNameOnly(node: ts.Identifier): boolean {
	const parent = node.parent;
	if (ts.isShorthandPropertyAssignment(parent)) return false;
	if (ts.isQualifiedName(parent)) return parent.right === node;
	if (ts.isLabeledStatement(parent) || ts.isBreakOrContinueStatement(parent)) return true;
	if (isJsxTagName(node)) return true;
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

function hasDeclare(node: ts.Node): boolean {
	const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
	return modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword) === true;
}

/** `declare const fetch: ...` names the global and emits nothing, so it declares no local. */
function isAmbient(declaration: Node): boolean {
	for (let node: ts.Node = declaration.compilerNode; node !== undefined; node = node.parent) {
		if (hasDeclare(node)) return true;
	}
	return false;
}

/** The value an identifier stands for. In `{ fetch }` that is the variable, not the new property. */
function valueDeclarations(identifier: Identifier): Node[] {
	const parent = identifier.getParent();
	const symbol = Node.isShorthandPropertyAssignment(parent)
		? parent.getValueSymbol()
		: identifier.getSymbol();
	return symbol?.getDeclarations() ?? [];
}

/** True when the identifier refers to a global rather than to something declared in the file. */
export function isGlobalReference(identifier: Identifier): boolean {
	const node = identifier.compilerNode;
	if (isNameOnly(node) || inTypePosition(node)) return false;
	const source = identifier.getSourceFile();
	return !valueDeclarations(identifier).some(
		(declaration) => declaration.getSourceFile() === source && !isAmbient(declaration),
	);
}
