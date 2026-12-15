import { type Identifier, Node, type SourceFile, SyntaxKind } from "ts-morph";
import { isGlobalReference } from "../check/globals.ts";
import { buildUrl, isWrapper, unwrapNode } from "../check/syntax.ts";
import { code, type Finding, finding } from "../check/types.ts";

/** Names for the global object, Node's included, and for the windows around the tool's frame. */
const GLOBAL_OBJECTS = new Set([
	"window",
	"globalThis",
	"global",
	"self",
	"frames",
	"top",
	"parent",
	"opener",
]);
/** Objects with banned members. Computed access on them could reach those members. */
const CONTAINERS = new Set([...GLOBAL_OBJECTS, "navigator", "document", "String"]);

const BRIDGE =
	"Load and save data through the bridge instead: `openware.files.open`, `openware.files.save`, `openware.scratch` or `openware.cloud`.";
const DECODE = "to decode bytes, use `new TextDecoder().decode(bytes)`.";

const network = (name: string): [string, string] => [
	"security:network",
	`${code(name)} reaches the network, and tools have no network access. ${BRIDGE}`,
];
const htmlWrite = (name: string): [string, string] => [
	"security:html-injection",
	`${code(name)} injects HTML. Render with Solid JSX instead.`,
];
const decode = (name: string, what: string): [string, string] => [
	"security:decode",
	`${code(name)} ${what}, which hides what the code does. Write the text literally in the source; ${DECODE}`,
];

const windowObject = (name: string): [string, string] => [
	"security:global-access",
	`${code(name)} hands out a window or document object, which can reach any global, including banned ones. Use a fixed property of \`window\` or \`document\` instead, like \`window.innerWidth\`.`,
];
export const nodeApi = (name: string): [string, string] => [
	"security:node",
	`${code(name)} is a Node API, and tool code and its tests use none. Take data through the bridge, and read test fixtures with the helpers of \`@openware/e2e\` and \`@openware/tool-sdk/testing\`.`,
];

type Banned = Record<string, [rule: string, message: string]>;

/** Network globals whose names nothing else uses, so they are banned as a member of any object too. */
const NETWORK_GLOBALS: Banned = {
	XMLHttpRequest: network("XMLHttpRequest"),
	WebSocket: network("WebSocket"),
	EventSource: network("EventSource"),
	RTCPeerConnection: network("RTCPeerConnection"),
	webkitRTCPeerConnection: network("webkitRTCPeerConnection"),
	mozRTCPeerConnection: network("mozRTCPeerConnection"),
	WebTransport: network("WebTransport"),
	importScripts: [
		"security:network",
		"`importScripts` loads code at runtime. Use a static `import` at the top of the worker file instead.",
	],
};

/**
 * Members that are never allowed, whatever object they are read from: a window reached through an
 * event or another frame has them too.
 */
export const BANNED_MEMBERS: Banned = {
	...NETWORK_GLOBALS,
	sendBeacon: network("sendBeacon"),
	fromCharCode: decode("fromCharCode", "builds text from numbers"),
	fromCodePoint: decode("fromCodePoint", "builds text from numbers"),
	defaultView: windowObject("defaultView"),
	contentWindow: windowObject("contentWindow"),
	contentDocument: windowObject("contentDocument"),
};

/** Globals and global members that are never allowed: rule id and the fix. */
const BANNED: Banned = {
	eval: [
		"security:eval",
		"`eval` runs code from a string. Write the code directly, and parse data with `JSON.parse`.",
	],
	Function: [
		"security:function-constructor",
		"The `Function` constructor runs code from a string. Write a normal function instead.",
	],
	fetch: network("fetch"),
	...NETWORK_GLOBALS,
	"document.write": htmlWrite("document.write"),
	"document.writeln": htmlWrite("document.writeln"),
	atob: decode("atob", "decodes hidden text"),
	process: nodeApi("process"),
	require: nodeApi("require"),
	module: nodeApi("module"),
	Bun: nodeApi("Bun"),
	Deno: nodeApi("Deno"),
};

const TIMERS = new Set(["setTimeout", "setInterval"]);
const WORKERS = new Set(["Worker", "SharedWorker"]);
const WATCHED = new Set([
	...CONTAINERS,
	...Object.keys(BANNED).map((name) => name.split(".")[0] ?? name),
	...TIMERS,
	...WORKERS,
	"Reflect",
]);

const WORKER_FIX =
	'Create a worker only as `new Worker(new URL("./worker.ts", import.meta.url), { type: "module" })`, with a relative path literal.';

interface Chain {
	/** Member names from the global down, for example `window`, `navigator`, `sendBeacon`. */
	names: string[];
	/** The outermost expression of the chain. */
	end: Node;
	/** True when the chain ends in `x[...]`. */
	computed: boolean;
}

function chainOf(identifier: Identifier): Chain {
	const names = [identifier.getText()];
	let end: Node = identifier;
	for (let parent = end.getParent(); parent !== undefined; parent = end.getParent()) {
		if (Node.isElementAccessExpression(parent) && parent.getExpression() === end) {
			return { names, end: parent, computed: true };
		}
		if (Node.isPropertyAccessExpression(parent) && parent.getExpression() === end) {
			names.push(parent.getName());
		} else if (!isWrapper(parent)) break;
		end = parent;
	}
	return { names, end, computed: false };
}

/** `window.self.fetch` -> `fetch`. A lone global object stays. */
function withoutGlobalObjects(names: string[]): string[] {
	let index = 0;
	while (index < names.length - 1 && GLOBAL_OBJECTS.has(names[index] ?? "")) index += 1;
	return names.slice(index);
}

function destructured(end: Node): string[] {
	const parent = end.getParent();
	if (!Node.isVariableDeclaration(parent) || parent.getInitializer() !== end) return [];
	const pattern = parent.getNameNode();
	if (!Node.isObjectBindingPattern(pattern)) return [];
	return pattern
		.getElements()
		.map((element) => element.getPropertyNameNode()?.getText() ?? element.getName());
}

function banned(names: string[]): [string, string] | undefined {
	return BANNED[names.slice(0, 2).join(".")] ?? BANNED[names[0] ?? ""];
}

function callArguments(end: Node): Node[] | undefined {
	const call = end.getParent();
	return Node.isCallExpression(call) && call.getExpression() === end
		? call.getArguments()
		: undefined;
}

function newArguments(end: Node): Node[] | undefined {
	const call = end.getParent();
	return Node.isNewExpression(call) && call.getExpression() === end
		? call.getArguments()
		: undefined;
}

/** Text, whatever type an assertion around it claims. */
function isStringLike(wrapped: Node | undefined): boolean {
	if (wrapped === undefined) return false;
	const node = unwrapNode(wrapped);
	if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) return true;
	if (Node.isTemplateExpression(node)) return true;
	return (
		Node.isBinaryExpression(node) && node.getOperatorToken().getKind() === SyntaxKind.PlusToken
	);
}

/** A variable or parameter of the file that holds text: a string initialiser or a `string` type. */
function isStringVariable(wrapped: Node | undefined): boolean {
	const node = wrapped === undefined ? undefined : unwrapNode(wrapped);
	if (!Node.isIdentifier(node)) return false;
	return (node.getSymbol()?.getDeclarations() ?? []).some(
		(declaration) =>
			(Node.isVariableDeclaration(declaration) || Node.isParameterDeclaration(declaration)) &&
			(isStringLike(declaration.getInitializer()) ||
				declaration.getTypeNode()?.getKind() === SyntaxKind.StringKeyword),
	);
}

function isRelativeWorkerUrl(node: Node | undefined): boolean {
	if (!Node.isNewExpression(node) || node.getArguments().length !== 2) return false;
	const path = buildUrl(node.compilerNode)?.path;
	return path !== undefined && /^\.\.?\//.test(path);
}

function isTypeof(end: Node): boolean {
	return Node.isTypeOfExpression(end.getParent());
}

function isReflectArgument(end: Node): boolean {
	const call = end.getParent();
	return (
		Node.isCallExpression(call) &&
		call.getArguments()[0] === end &&
		withoutGlobalObjects(call.getExpression().getText().split("."))[0] === "Reflect"
	);
}

type Report = (rule: string, message: string) => void;

function checkReflect(chain: Chain, report: Report): void {
	const [target] = callArguments(chain.end) ?? [];
	if (target === undefined) return;
	const names = withoutGlobalObjects(target.getText().split("."));
	if (names.length !== 1 || !CONTAINERS.has(names[0] ?? "")) return;
	report(
		"security:global-access",
		`\`Reflect\` on ${code(target.getText())} can reach any global, including banned ones. Use a fixed property name, like \`window.innerWidth\`.`,
	);
}

function checkCalls(names: string[], chain: Chain, report: Report): void {
	const [name] = names;
	if (names.length !== 1 || name === undefined) return;
	if (TIMERS.has(name)) {
		const [first] = callArguments(chain.end) ?? [];
		if (isStringLike(first) || isStringVariable(first)) {
			report(
				"security:string-timer",
				`${code(name)} with a string runs code from text. Pass a function, like \`${name}(() => update(), 100)\`.`,
			);
		}
	}
	if (WORKERS.has(name) && !isTypeof(chain.end)) {
		const args = newArguments(chain.end);
		if (args === undefined || !isRelativeWorkerUrl(args[0])) report("security:worker", WORKER_FIX);
	}
}

function isStored(end: Node): boolean {
	const parent = end.getParent();
	if (Node.isVariableDeclaration(parent)) return parent.getInitializer() === end;
	return (
		Node.isBinaryExpression(parent) &&
		parent.getRight() === end &&
		parent.getOperatorToken().getKind() === SyntaxKind.EqualsToken
	);
}

function checkGlobalObjectValue(names: string[], chain: Chain, report: Report): void {
	const [name = ""] = names;
	if (names.length !== 1) return;
	if (name === "document" && isStored(chain.end)) {
		report(
			"security:global-access",
			"`document` stored under another name hides which of its members the code uses, including banned ones. Use it directly, like `document.title`.",
		);
	}
	if (!GLOBAL_OBJECTS.has(name) || isTypeof(chain.end) || isReflectArgument(chain.end)) return;
	report(
		"security:global-access",
		`${code(name)} used as a value can reach any global, including banned ones. Use a fixed property instead, like \`window.innerWidth\`; do not pass, store or destructure ${code(name)} as a whole.`,
	);
}

function checkChain(chain: Chain, report: Report): void {
	const names = withoutGlobalObjects(chain.names);
	if (chain.computed && names.length === 1 && CONTAINERS.has(names[0] ?? "")) {
		report(
			"security:global-access",
			`Computed access on ${code(names[0] ?? "")} can reach any global or member, including banned ones. Use a fixed property name instead, like \`window.innerWidth\`.`,
		);
		return;
	}
	const pattern = destructured(chain.end);
	const variants = pattern.map((name) => withoutGlobalObjects([...chain.names, name]));
	for (const variant of [names, ...variants]) {
		const found = banned(variant);
		if (found !== undefined) report(...found);
	}
	if (names.join(".").startsWith("Reflect.get")) checkReflect(chain, report);
	checkCalls(names, chain, report);
	if (pattern.length === 0) checkGlobalObjectValue(names, chain, report);
}

/** Banned globals, reached directly or through a name for the global object, such as `window`. */
export function globalFindings(path: string, source: SourceFile): Finding[] {
	const found: Finding[] = [];
	for (const identifier of source.getDescendantsOfKind(SyntaxKind.Identifier)) {
		if (!WATCHED.has(identifier.getText()) || !isGlobalReference(identifier)) continue;
		const line = identifier.getStartLineNumber();
		checkChain(chainOf(identifier), (rule, message) =>
			found.push(finding(rule, path, message, line)),
		);
	}
	return found;
}
