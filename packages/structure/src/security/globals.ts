import { type Identifier, Node, type SourceFile, SyntaxKind } from "ts-morph";
import { isGlobalReference } from "../check/globals.ts";
import { code, type Finding, finding } from "../check/types.ts";

const GLOBAL_OBJECTS = new Set(["window", "globalThis", "self"]);
/** Objects with banned members. Computed access on them could reach those members. */
const CONTAINERS = new Set([...GLOBAL_OBJECTS, "navigator", "document", "String"]);

const BRIDGE =
	"Load and save data through the bridge instead: `suite.files.open`, `suite.files.save`, `suite.scratch` or `suite.cloud`.";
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

/** Globals and global members that are never allowed: rule id and the fix. */
const BANNED: Record<string, [rule: string, message: string]> = {
	eval: [
		"security:eval",
		"`eval` runs code from a string. Write the code directly, and parse data with `JSON.parse`.",
	],
	Function: [
		"security:function-constructor",
		"The `Function` constructor runs code from a string. Write a normal function instead.",
	],
	fetch: network("fetch"),
	XMLHttpRequest: network("XMLHttpRequest"),
	WebSocket: network("WebSocket"),
	EventSource: network("EventSource"),
	RTCPeerConnection: network("RTCPeerConnection"),
	WebTransport: network("WebTransport"),
	"navigator.sendBeacon": network("navigator.sendBeacon"),
	importScripts: [
		"security:network",
		"`importScripts` loads code at runtime. Use a static `import` at the top of the worker file instead.",
	],
	"document.write": htmlWrite("document.write"),
	"document.writeln": htmlWrite("document.writeln"),
	atob: decode("atob", "decodes hidden text"),
	"String.fromCharCode": decode("String.fromCharCode", "builds text from numbers"),
	"String.fromCodePoint": decode("String.fromCodePoint", "builds text from numbers"),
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
		if (!Node.isPropertyAccessExpression(parent) || parent.getExpression() !== end) break;
		names.push(parent.getName());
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

function isStringLike(node: Node | undefined): boolean {
	if (node === undefined) return false;
	if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) return true;
	if (Node.isTemplateExpression(node)) return true;
	return (
		Node.isBinaryExpression(node) && node.getOperatorToken().getKind() === SyntaxKind.PlusToken
	);
}

function isRelativeWorkerUrl(node: Node | undefined): boolean {
	if (!Node.isNewExpression(node) || node.getExpression().getText() !== "URL") return false;
	const [path, base, ...rest] = node.getArguments();
	const isLiteral = Node.isStringLiteral(path) || Node.isNoSubstitutionTemplateLiteral(path);
	return (
		rest.length === 0 &&
		isLiteral &&
		/^\.\.?\//.test(path.getLiteralValue()) &&
		base?.getText() === "import.meta.url"
	);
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
		if (isStringLike(first)) {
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

function checkGlobalObjectValue(names: string[], chain: Chain, report: Report): void {
	const [name = ""] = names;
	if (names.length !== 1 || !GLOBAL_OBJECTS.has(name)) return;
	if (isTypeof(chain.end) || isReflectArgument(chain.end)) return;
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

/** Banned globals, reached directly or through `window`, `globalThis` or `self`. */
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
