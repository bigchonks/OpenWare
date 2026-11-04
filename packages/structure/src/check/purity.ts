import { type Identifier, Node, type SourceFile, SyntaxKind } from "ts-morph";
import { isGlobalReference } from "./globals.ts";
import { type Context, code, type Finding, finding } from "./types.ts";

function memberName(node: Node): string | undefined {
	if (Node.isPropertyAccessExpression(node)) return node.getName();
	if (Node.isElementAccessExpression(node)) {
		const argument = node.getArgumentExpression();
		return argument !== undefined && Node.isStringLiteral(argument)
			? argument.getLiteralValue()
			: undefined;
	}
	return undefined;
}

function destructuredNames(parent: Node): string[] {
	if (!Node.isVariableDeclaration(parent)) return [];
	const pattern = parent.getNameNode();
	if (!Node.isObjectBindingPattern(pattern)) return [];
	return pattern
		.getElements()
		.map((element) => element.getPropertyNameNode()?.getText() ?? element.getName());
}

/** Members such as `Math.random` used through `Math.random`, `Math["random"]` or `const { random } = Math`. */
function usedMembers(identifier: Identifier): string[] {
	const parent = identifier.getParent();
	if (parent === undefined) return [];
	const isObject =
		(Node.isPropertyAccessExpression(parent) || Node.isElementAccessExpression(parent)) &&
		parent.getExpression() === identifier;
	const names = isObject ? [memberName(parent)] : destructuredNames(parent);
	return names.flatMap((name) => (name === undefined ? [] : [`${identifier.getText()}.${name}`]));
}

const FIX =
	"Logic must be pure: read it in state.ts or a component and pass the value in as a parameter.";

interface Banned {
	globals: Set<string>;
	members: Set<string>;
	objects: Set<string>;
}

function impureUses(path: string, source: SourceFile, banned: Banned): Finding[] {
	return source.getDescendantsOfKind(SyntaxKind.Identifier).flatMap((identifier) => {
		const name = identifier.getText();
		if (!banned.globals.has(name) && !banned.objects.has(name)) return [];
		if (!isGlobalReference(identifier)) return [];
		const used = banned.globals.has(name)
			? [name]
			: usedMembers(identifier).filter((member) => banned.members.has(member));
		return used.map((what) =>
			finding(
				"pure",
				path,
				`${code(what)} is not allowed in logic. ${FIX}`,
				identifier.getStartLineNumber(),
			),
		);
	});
}

export function checkPurity(context: Context): Finding[] {
	const { impureGlobals, impureMembers } = context.structure;
	const banned = {
		globals: new Set(impureGlobals),
		members: new Set(impureMembers),
		objects: new Set(impureMembers.map((member) => member.split(".")[0] ?? member)),
	};
	return context.files.flatMap((file) => {
		const source = context.sources.get(file.path);
		if (source === undefined || file.role?.pure !== true) return [];
		return impureUses(file.path, source, banned);
	});
}
