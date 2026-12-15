import { posix } from "node:path";
import { type SourceFile, ts } from "ts-morph";
import { buildUrl, literalText, unwrap } from "../check/syntax.ts";
import { code, type Finding, finding } from "../check/types.ts";
import { dirOf } from "../names.ts";
import { BANNED_MEMBERS, nodeApi } from "./globals.ts";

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
/** Vite turns these into imports of every file a pattern matches. */
const GLOB_IMPORTS = new Set(["glob", "globEager"]);
const NODE_META = new Set(["dirname", "filename", "resolve"]);

type Problem = [rule: string, message: string];

const CONSTRUCTOR: Problem = [
	"security:function-constructor",
	'`constructor`, as a member or as the text `"constructor"`, reaches the `Function` constructor, which builds a function from a string. Write a normal function instead.',
];

export interface SinkOptions {
	/** Whether a repository-relative path is a file of the scanned file's own tool with a role. */
	isOwnFile: (path: string) => boolean;
	/** True for the owner's vite.config.ts, which runs in Node and names its own folder. */
	buildConfig: boolean;
}

function memberName(node: ts.Node): string | undefined {
	if (ts.isPropertyAccessExpression(node)) return node.name.text;
	return ts.isElementAccessExpression(node) ? literalText(node.argumentExpression) : undefined;
}

function keyText(name: ts.Node | undefined): string | undefined {
	if (name === undefined) return undefined;
	if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name)) return name.text;
	return literalText(ts.isComputedPropertyName(name) ? name.expression : name);
}

function isAssignment(kind: ts.SyntaxKind): boolean {
	return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
}

function isTransparent(node: ts.Node): boolean {
	return (
		ts.isArrayLiteralExpression(node) ||
		ts.isSpreadElement(node) ||
		ts.isParenthesizedExpression(node) ||
		ts.isNonNullExpression(node) ||
		ts.isAsExpression(node) ||
		ts.isSatisfiesExpression(node)
	);
}

/** True when the expression is written to: `x = 1`, `x += 1`, `[x] = list` or `({ a: x } = value)`. */
function isAssignmentTarget(node: ts.Node): boolean {
	const parent = node.parent;
	if (ts.isBinaryExpression(parent)) {
		return parent.left === node && isAssignment(parent.operatorToken.kind);
	}
	if (ts.isForOfStatement(parent) || ts.isForInStatement(parent)) {
		return parent.initializer === node;
	}
	if (ts.isPropertyAssignment(parent)) {
		return parent.initializer === node && isAssignmentTarget(parent.parent);
	}
	return isTransparent(parent) && isAssignmentTarget(parent);
}

type ObjectMember = Exclude<ts.ObjectLiteralElementLike, ts.SpreadAssignment>;

function isObjectMember(node: ts.Node): node is ObjectMember {
	return (
		ts.isObjectLiteralExpression(node.parent) &&
		ts.isObjectLiteralElementLike(node) &&
		!ts.isSpreadAssignment(node)
	);
}

/** The member a pattern reads from an object: `const { name } = x` or `({ name: local } = x)`. */
function destructuredMember(node: ts.Node): string | undefined {
	if (ts.isBindingElement(node)) {
		const isMember = ts.isObjectBindingPattern(node.parent) && node.dotDotDotToken === undefined;
		return isMember ? keyText(node.propertyName ?? node.name) : undefined;
	}
	return isObjectMember(node) && isAssignmentTarget(node.parent) ? keyText(node.name) : undefined;
}

/** The member an object literal defines: `{ name: value }`, `{ name }` or `{ name() {} }`. */
function definedMember(node: ts.Node): string | undefined {
	return isObjectMember(node) && !isAssignmentTarget(node.parent) ? keyText(node.name) : undefined;
}

function settingHtml(property: string): Problem {
	return ["security:html-injection", `Setting ${code(property)} injects HTML. ${RENDER_FIX}`];
}

function memberProblem(node: ts.Node): Problem | undefined {
	const accessed = memberName(node);
	const read = accessed ?? destructuredMember(node);
	const defined = definedMember(node);
	const name = read ?? defined ?? "";
	if (Object.hasOwn(BANNED_MEMBERS, name)) return BANNED_MEMBERS[name];
	if (read === "constructor") return CONSTRUCTOR;
	if (read !== undefined && HTML_METHODS.has(read)) {
		return ["security:html-injection", `${code(read)} injects HTML. ${RENDER_FIX}`];
	}
	const written = accessed !== undefined && isAssignmentTarget(node) ? accessed : defined;
	return written !== undefined && HTML_PROPERTIES.has(written) ? settingHtml(written) : undefined;
}

/** The text an expression always has: a string literal, or literals joined by `+` or a template. */
function fixedText(node: ts.Node): string | undefined {
	const inner = unwrap(node);
	if (ts.isStringLiteralLike(inner)) return inner.text;
	if (ts.isBinaryExpression(inner) && inner.operatorToken.kind === ts.SyntaxKind.PlusToken) {
		const left = fixedText(inner.left);
		const right = fixedText(inner.right);
		return left === undefined || right === undefined ? undefined : left + right;
	}
	if (!ts.isTemplateExpression(inner)) return undefined;
	let text = inner.head.text;
	for (const span of inner.templateSpans) {
		const part = fixedText(span.expression);
		if (part === undefined) return undefined;
		text += part + span.literal.text;
	}
	return text;
}

/** The text `"constructor"`, which `Reflect.get` or a property descriptor turns into the member. */
function constructorText(node: ts.Node): Problem | undefined {
	const isText =
		ts.isStringLiteralLike(node) || ts.isBinaryExpression(node) || ts.isTemplateExpression(node);
	return isText && fixedText(node) === "constructor" ? CONSTRUCTOR : undefined;
}

function jsxProblem(node: ts.Node): Problem | undefined {
	if (!ts.isJsxAttribute(node)) return undefined;
	const name = ts.isJsxNamespacedName(node.name) ? node.name.name.text : node.name.text;
	return HTML_PROPERTIES.has(name) ? settingHtml(name) : undefined;
}

function scriptTag(argument: ts.Node | undefined): Problem | undefined {
	const tag = literalText(argument);
	if (tag === undefined) {
		return [
			"security:script-element",
			"Pass `createElement` a literal tag name, or render with Solid JSX.",
		];
	}
	return tag.trim().toLowerCase() === "script"
		? ["security:script-element", SCRIPT_FIX]
		: undefined;
}

function attributeProblem(method: string, argument: ts.Node | undefined): Problem | undefined {
	const name = literalText(argument)?.trim().toLowerCase();
	if (name === undefined) {
		return [
			"security:event-attribute",
			`Pass ${code(method)} a literal attribute name, so the check can see that it is not an event handler.`,
		];
	}
	if (name.startsWith("on")) {
		return [
			"security:event-attribute",
			`Setting the ${code(name)} attribute runs inline code. Attach the handler in a Solid component, like \`<button onClick={save}>\`.`,
		];
	}
	return name === "srcdoc" ? settingHtml(name) : undefined;
}

function isImportMeta(node: ts.Node): node is ts.MetaProperty {
	return ts.isMetaProperty(node) && node.keywordToken === ts.SyntaxKind.ImportKeyword;
}

/** `new URL(path, import.meta.url)`, which the build resolves and bundles, in a worker or not. */
function assetUrlProblem(
	call: ts.NewExpression,
	path: string,
	options: SinkOptions,
): Problem | undefined {
	const url = buildUrl(call);
	if (url === undefined) return undefined;
	const literal = url.path;
	const isRelative = literal !== undefined && /^\.\.?\//.test(literal);
	if (isRelative && options.isOwnFile(posix.normalize(posix.join(dirOf(path), literal)))) {
		return undefined;
	}
	const what = literal === undefined ? "A computed path" : code(literal);
	return [
		"security:asset-url",
		`${what} is not a file of this tool. \`new URL(..., import.meta.url)\` makes the build bundle the file it names, so it takes a relative path literal to one of the tool's own files, like \`new URL("./render-worker.ts", import.meta.url)\`.`,
	];
}

function callProblem(node: ts.Node, path: string, options: SinkOptions): Problem | undefined {
	if (ts.isNewExpression(node)) return assetUrlProblem(node, path, options);
	if (!ts.isCallExpression(node)) return undefined;
	if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
		return [
			"security:dynamic-import",
			"`import()` loads code at runtime. Use a static `import` at the top of the file.",
		];
	}
	const [first, second] = node.arguments;
	switch (memberName(unwrap(node.expression))) {
		case "createElement":
			return scriptTag(first);
		case "createElementNS":
			return scriptTag(second);
		case "setAttribute":
			return attributeProblem("setAttribute", first);
		case "setAttributeNS":
			return attributeProblem("setAttributeNS", second);
		default:
			return undefined;
	}
}

function importMetaProblem(node: ts.Node, options: SinkOptions): Problem | undefined {
	if (!isImportMeta(node)) return undefined;
	const parent = node.parent;
	const isObject = ts.isPropertyAccessExpression(parent) && parent.expression === node;
	if (!isObject) {
		return [
			"security:global-access",
			"`import.meta` used as a value hides which of its members the code reads. Use a fixed property, like `import.meta.url`.",
		];
	}
	const name = parent.name.text;
	if (GLOB_IMPORTS.has(name)) {
		return [
			"security:dynamic-import",
			`${code(`import.meta.${name}`)} imports every file a pattern matches. Use a static \`import\` for each file, at the top of the file.`,
		];
	}
	return NODE_META.has(name) && !options.buildConfig ? nodeApi(`import.meta.${name}`) : undefined;
}

function nodeProblem(node: ts.Node, path: string, options: SinkOptions): Problem | undefined {
	return (
		memberProblem(node) ??
		constructorText(node) ??
		jsxProblem(node) ??
		callProblem(node, path, options) ??
		importMetaProblem(node, options)
	);
}

/**
 * Sinks that count on any object: HTML injection, script elements, members no tool may read, the
 * text `"constructor"`, `import()`, and the `import.meta` forms that load or locate files.
 */
export function sinkFindings(path: string, source: SourceFile, options: SinkOptions): Finding[] {
	const file = source.compilerNode;
	const found: Finding[] = [];
	const visit = (node: ts.Node): void => {
		const problem = nodeProblem(node, path, options);
		if (problem !== undefined) {
			const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
			found.push(finding(problem[0], path, problem[1], line + 1));
		}
		ts.forEachChild(node, visit);
	};
	ts.forEachChild(file, visit);
	return found;
}
