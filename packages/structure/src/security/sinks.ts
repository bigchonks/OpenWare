import { Node, type SourceFile, SyntaxKind, ts } from "ts-morph";
import { code, type Finding, finding } from "../check/types.ts";

const HTML_PROPERTIES = new Set(["innerHTML", "outerHTML", "srcdoc"]);
const HTML_METHODS = new Set([
	"insertAdjacentHTML",
	"createContextualFragment",
	"setHTMLUnsafe",
	"parseHTMLUnsafe",
]);
const RENDER_FIX = "Render with Solid JSX instead, or set `textContent` for plain text.";
const SCRIPT_FIX =
	"Creating `<script>` elements loads code at runtime. Use a static `import` instead.";

function memberName(node: Node): string | undefined {
	if (Node.isPropertyAccessExpression(node)) return node.getName();
	if (!Node.isElementAccessExpression(node)) return undefined;
	const argument = node.getArgumentExpression();
	return Node.isStringLiteral(argument) || Node.isNoSubstitutionTemplateLiteral(argument)
		? argument.getLiteralValue()
		: undefined;
}

function isAssignment(node: Node): boolean {
	if (!Node.isBinaryExpression(node)) return false;
	const kind = node.getOperatorToken().getKind();
	return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}

function htmlAssignment(node: Node): string | undefined {
	if (!isAssignment(node) || !Node.isBinaryExpression(node)) return undefined;
	const name = memberName(node.getLeft());
	return name !== undefined && HTML_PROPERTIES.has(name) ? name : undefined;
}

function jsxHtmlAttribute(node: Node): string | undefined {
	if (!Node.isJsxAttribute(node)) return undefined;
	const name = node.getNameNode().getText().replace(/^\w+:/, "");
	return HTML_PROPERTIES.has(name) ? name : undefined;
}

function scriptTag(argument: Node | undefined): string | undefined {
	if (argument === undefined) return undefined;
	if (Node.isStringLiteral(argument) || Node.isNoSubstitutionTemplateLiteral(argument)) {
		return argument.getLiteralValue().trim().toLowerCase() === "script" ? SCRIPT_FIX : undefined;
	}
	return "Pass `createElement` a literal tag name, or render with Solid JSX.";
}

function callFinding(call: Node): [string, string] | undefined {
	if (!Node.isCallExpression(call) && !Node.isNewExpression(call)) return undefined;
	const callee = call.getExpression();
	const args = call.getArguments();
	if (callee.getKind() === SyntaxKind.ImportKeyword) {
		return [
			"security:dynamic-import",
			"`import()` loads code at runtime. Use a static `import` at the top of the file.",
		];
	}
	const name = memberName(callee);
	if (name === "constructor") {
		return [
			"security:function-constructor",
			"Calling `.constructor` can build a `Function` from a string. Write a normal function instead.",
		];
	}
	const tag = name === "createElement" ? args[0] : name === "createElementNS" ? args[1] : null;
	const problem = tag === null ? undefined : scriptTag(tag);
	return problem === undefined ? undefined : ["security:script-element", problem];
}

function nodeFinding(node: Node): [string, string] | undefined {
	const property = htmlAssignment(node) ?? jsxHtmlAttribute(node);
	if (property !== undefined) {
		return ["security:html-injection", `Setting ${code(property)} injects HTML. ${RENDER_FIX}`];
	}
	const method = memberName(node);
	if (method !== undefined && HTML_METHODS.has(method)) {
		return ["security:html-injection", `${code(method)} injects HTML. ${RENDER_FIX}`];
	}
	return callFinding(node);
}

/** HTML injection, script elements, `import()` and `.constructor` calls, on any object. */
export function sinkFindings(path: string, source: SourceFile): Finding[] {
	return source.getDescendants().flatMap((node) => {
		const found = nodeFinding(node);
		return found === undefined
			? []
			: [finding(found[0], path, found[1], node.getStartLineNumber())];
	});
}
