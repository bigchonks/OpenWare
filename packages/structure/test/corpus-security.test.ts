import { afterAll, describe, expect, it } from "vitest";
import {
	cleanupRepos,
	exampleRepo,
	expected,
	type MisplacedChange,
	type Repo,
	tool,
} from "./helpers.ts";

const INSPECT = tool("src/features/inspect");
const STATE = `${INSPECT}/state.ts`;
const PANEL = `${INSPECT}/ui/inspect-panel.tsx`;
const HTML = tool("index.html");

function stateCode(line: string): MisplacedChange["apply"] {
	return (repo) => repo.edit(STATE, (text) => `${text}\n${line}\n`);
}

function html(change: (text: string) => string): MisplacedChange["apply"] {
	return (repo) => repo.edit(HTML, change);
}

function rejects(name: string, rule: string, line: string, message?: RegExp): MisplacedChange {
	const change = { name, rule: `security:${rule}`, file: STATE, apply: stateCode(line) };
	return message === undefined ? change : { ...change, message };
}

const CODE: MisplacedChange[] = [
	rejects("eval", "eval", "export const run = (text: string) => eval(text);", /JSON\.parse/),
	rejects("eval through window", "eval", 'export const run = () => window.eval("1");'),
	rejects(
		"new Function",
		"function-constructor",
		'export const run = new Function("return 1");',
		/normal function/,
	),
	rejects("a Function call", "function-constructor", 'export const run = Function("return 1");'),
	rejects(
		"a .constructor call",
		"function-constructor",
		'export const run = (() => 1).constructor("return 2");',
	),
	rejects(
		"setTimeout with a string",
		"string-timer",
		'setTimeout("refresh()", 10);',
		/Pass a function/,
	),
	rejects("setInterval with a template", "string-timer", "setInterval(`tick()`, 10);"),
	rejects(
		"a dynamic import",
		"dynamic-import",
		'export const load = () => import("./logic/checksum.ts");',
		/static `import`/,
	),
	rejects("fetch", "network", 'export const load = () => fetch("/x");', /`suite\.files\.open`/),
	rejects(
		"fetch through globalThis",
		"network",
		'export const load = () => globalThis.fetch("/x");',
	),
	rejects(
		"fetch through window.self",
		"network",
		'export const load = () => window.self.fetch("/x");',
	),
	rejects("XMLHttpRequest", "network", "export const request = new XMLHttpRequest();"),
	rejects(
		"WebSocket through window",
		"network",
		'export const socket = new window.WebSocket("x");',
	),
	rejects("EventSource", "network", 'export const events = new EventSource("/x");'),
	rejects("RTCPeerConnection", "network", "export const peer = new RTCPeerConnection();"),
	rejects("WebTransport", "network", 'export const link = new WebTransport("https://x");'),
	rejects("navigator.sendBeacon", "network", 'navigator.sendBeacon("/x", "data");'),
	rejects("importScripts through self", "network", 'self.importScripts("x.js");'),
	rejects("fetch destructured from window", "network", "export const { fetch: get } = window;"),
	rejects(
		"a script element",
		"script-element",
		'export const tag = document.createElement("script");',
	),
	rejects(
		"createElement with a computed tag",
		"script-element",
		"export const make = (tag: string) => document.createElement(tag);",
		/literal tag name/,
	),
	rejects("document.write", "html-injection", 'document.write("<p>x</p>");'),
	rejects(
		"assigning innerHTML",
		"html-injection",
		"export const show = (el: Element, html: string) => {\n\tel.innerHTML = html;\n};",
		/Solid JSX/,
	),
	rejects(
		"appending to outerHTML",
		"html-injection",
		'export const show = (el: Element) => {\n\tel["outerHTML"] += "<b>";\n};',
	),
	rejects(
		"insertAdjacentHTML",
		"html-injection",
		'export const show = (el: Element) => el.insertAdjacentHTML("beforeend", "<b>");',
	),
	rejects(
		"computed access on window",
		"global-access",
		"export const read = (name: string) => window[name as keyof Window];",
		/fixed property name/,
	),
	rejects(
		"computed access on globalThis with a literal",
		"global-access",
		'export const load = globalThis["fetch"];',
	),
	rejects(
		"Reflect.get on window",
		"global-access",
		'export const load = Reflect.get(window, "fe" + "tch");',
	),
	rejects("storing window", "global-access", "export const scope = window;"),
	rejects(
		"a worker from another origin",
		"worker",
		'export const worker = new Worker("https://example.com/w.js");',
		/new URL\("\.\/worker\.ts", import\.meta\.url\)/,
	),
	rejects(
		"a worker URL that is not relative",
		"worker",
		'export const worker = new Worker(new URL("https://x/w.js", import.meta.url));',
	),
	rejects(
		"a shared worker from a variable",
		"worker",
		"export const start = (url: URL) => new SharedWorker(url);",
	),
	rejects(
		"String.fromCharCode",
		"decode",
		"export const word = String.fromCharCode(102, 101, 116, 99, 104);",
		/TextDecoder/,
	),
	rejects("atob", "decode", 'export const word = atob("ZmV0Y2g=");'),
	rejects(
		"a line over 400 characters",
		"long-line",
		`export const LIST = [${Array.from({ length: 100 }, (_, i) => i).join(", ")}];`,
		/the limit is 400/,
	),
	rejects(
		"a long base64 string",
		"encoded-string",
		`export const BLOB = "${"QUJD".repeat(70)}==";`,
		/base64 or hex/,
	),
	rejects("a long hex template", "encoded-string", `export const HEX = \`${"0f".repeat(140)}\`;`),
	rejects(
		"many \\x escapes",
		"escapes",
		`export const TEXT = "${"\\x41".repeat(21)}";`,
		/21 `\\x` or `\\u` escapes/,
	),
	{
		name: "innerHTML in JSX",
		rule: "security:html-injection",
		file: PANEL,
		apply: (repo) =>
			repo.edit(PANEL, (text) =>
				text.replace('<h2 id="inspect-heading">', '<h2 id="inspect-heading" innerHTML="<b>x</b>">'),
			),
	},
];

const PAGE: MisplacedChange[] = [
	{
		name: "an inline script",
		rule: "security:inline-script",
		file: HTML,
		message: /src="\/src\/main\.tsx"/,
		apply: html((text) => text.replace("</body>", "\t<script>window.x = 1;</script>\n\t</body>")),
	},
	{
		name: "a script from another origin",
		rule: "security:external-source",
		file: HTML,
		apply: html((text) =>
			text.replace('src="/src/main.tsx"', 'src="https://cdn.example.com/a.js"'),
		),
	},
	{
		name: "a protocol-relative stylesheet",
		rule: "security:external-source",
		file: HTML,
		apply: html((text) =>
			text.replace(
				"</head>",
				'\t<link rel="stylesheet" href="//cdn.example.com/a.css" />\n\t</head>',
			),
		),
	},
	{
		name: "an event attribute",
		rule: "security:event-attribute",
		file: HTML,
		message: /`onload`/,
		apply: html((text) => text.replace("<body>", '<body onload="start()">')),
	},
	{
		name: "a javascript: URL",
		rule: "security:javascript-url",
		file: HTML,
		apply: html((text) =>
			text.replace("<body>", '<body>\n\t\t<a href="javascript:alert(1)">x</a>'),
		),
	},
	{
		name: "a javascript: URL hidden by entities",
		rule: "security:javascript-url",
		file: HTML,
		apply: html((text) =>
			text.replace("<body>", '<body>\n\t\t<a href="&#106;ava&#x73;cript&colon;alert(1)">x</a>'),
		),
	},
];

const HARMLESS: [string, (repo: Repo) => void][] = [
	[
		"local names and properties that share a banned name",
		stateCode(`interface Options {
	window: number;
	fetch: () => string;
}

export function describeOptions(fetch: (url: string) => string, options: Options): string {
	const eval2 = { eval: 1, atob: 2 };
	return \`\${fetch("x")} \${options.window} \${options.fetch()} \${eval2.eval}\`;
}`),
	],
	[
		"fixed members of window and typeof checks",
		stateCode(`export function viewport(): number {
	if (typeof window === "undefined") return 0;
	window.addEventListener("resize", () => undefined);
	return window.innerWidth + document.title.length;
}`),
	],
	[
		"timers with functions",
		stateCode(`export function later(run: () => void): void {
	setTimeout(run, 10);
	setInterval(() => run(), 100);
}`),
	],
	[
		"a module worker from a relative URL",
		stateCode(
			'export const worker = new Worker(new URL("./logic/worker.ts", import.meta.url), { type: "module" });',
		),
	],
	[
		"reading innerHTML and setting textContent",
		stateCode(`export function copyText(from: Element, to: Element): number {
	to.textContent = from.textContent;
	return from.innerHTML.length + document.createElement("canvas").width;
}`),
	],
	[
		"strings and comments that mention banned names",
		stateCode(`// Never call eval or fetch here.
export const NOTE = "fetch(url) and eval(x) and <script> are only text";`),
	],
	[
		"long prose and a short base64 string",
		stateCode(`export const PROSE = "${"Merge the pages in order. ".repeat(12)}";
export const SMALL = "${"QUJD".repeat(64)}";
export const ESCAPES = "${"\\x41".repeat(20)}";`),
	],
	[
		"HTML comments, local links and attributes that only start with on",
		html((text) =>
			text
				.replace(
					"<body>",
					'<body>\n\t\t<!-- <script>alert(1)</script> -->\n\t\t<a href="/help">Help</a>',
				)
				.replace("<head>", '<head>\n\t\t<meta name="description" content="online tools" />'),
		),
	],
];

afterAll(cleanupRepos);

function securityAfter(change: MisplacedChange) {
	const repo = exampleRepo();
	change.apply(repo);
	return repo.security();
}

describe("the security scan", () => {
	it("accepts the example tool", () => {
		expect(exampleRepo().security()).toEqual([]);
	});

	describe.each([
		["code", CODE],
		["index.html", PAGE],
	])("rejects %s", (_group, changes) => {
		it.each(changes.map((change) => [change.name, change] as const))("%s", (_name, change) => {
			expect(securityAfter(change)).toContainEqual(expected(change));
		});
	});

	it.each(HARMLESS)("accepts %s", (_name, apply) => {
		const repo = exampleRepo();
		apply(repo);
		expect(repo.security()).toEqual([]);
	});
});
