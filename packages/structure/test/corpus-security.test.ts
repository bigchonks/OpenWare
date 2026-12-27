import { afterAll, describe, expect, it } from "vitest";
import { checkSecurity } from "../src/security/index.ts";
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
const WORKER = tool("src/model/render-worker.ts");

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
	rejects("fetch", "network", 'export const load = () => fetch("/x");', /`openware\.files\.open`/),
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
	rejects(
		"fetch behind an ambient declaration",
		"network",
		'declare const fetch: (url: string) => Promise<Response>;\nexport const load = () => fetch("/x");',
	),
	rejects(
		"atob behind an ambient function",
		"decode",
		'declare function atob(text: string): string;\nexport const word = atob("ZmV0Y2g=");',
	),
	rejects(
		"fetch behind a global augmentation",
		"network",
		'declare global {\n\tvar fetch: (url: string) => Promise<Response>;\n}\nexport const load = () => fetch("/x");',
	),
	rejects(
		"a prefixed RTCPeerConnection behind an ambient declaration",
		"network",
		"declare const webkitRTCPeerConnection: new () => object;\nexport const peer = new webkitRTCPeerConnection();",
	),
	rejects("fetch stored with a shorthand property", "network", "export const api = { fetch };"),
	rejects("fetch through frames", "network", 'export const load = () => frames.fetch("/x");'),
	rejects(
		"fetch through window.top",
		"network",
		'export const load = () => window.top?.fetch("/x");',
	),
	rejects("fetch through opener", "network", 'export const load = () => opener.fetch("/x");'),
	rejects(
		"eval through window.frames",
		"eval",
		'export const run = () => window.frames.eval("1");',
	),
	rejects(
		"RTCPeerConnection through parent",
		"network",
		"export const peer = new parent.RTCPeerConnection();",
	),
	rejects("storing top", "global-access", "export const outer = top;"),
	rejects(
		"fetch through a cast window",
		"network",
		'export const load = () => (window as Window).fetch("/x");',
	),
	rejects(
		"document.defaultView",
		"global-access",
		'export const load = () => document.defaultView?.fetch("/x");',
		/`defaultView` hands out a window/,
	),
	rejects(
		"a frame's contentWindow",
		"global-access",
		"export const inner = (frame: HTMLIFrameElement) => frame.contentWindow;",
	),
	rejects(
		"a frame's contentDocument",
		"global-access",
		'export const inner = (frame: HTMLIFrameElement) => frame["contentDocument"];',
	),
	rejects(
		"WebSocket from a window an event hands over",
		"network",
		'export const open = (event: MessageEvent) => new (event.source as typeof window).WebSocket("x");',
	),
	rejects(
		"RTCPeerConnection destructured from a parameter",
		"network",
		"export const peer = ({ RTCPeerConnection: Peer }: typeof window) => new Peer();",
	),
	rejects(
		"mozRTCPeerConnection through window",
		"network",
		"export const peer = new window.mozRTCPeerConnection();",
	),
	rejects(
		"sendBeacon through an alias of navigator",
		"network",
		'const nav = navigator;\nnav.sendBeacon("/x", "data");',
	),
	rejects(
		"fromCharCode through an alias of String",
		"decode",
		"const text = String;\nexport const word = text.fromCharCode(102, 101);",
	),
	rejects(
		"document stored under another name",
		"global-access",
		'const page = document;\npage.write("<p>x</p>");',
		/`document` stored under another name/,
	),
	rejects(
		"document.write through a cast",
		"html-injection",
		'export const show = () => (document as Document).write("<p>x</p>");',
	),
	rejects(
		"import.meta.glob",
		"dynamic-import",
		'export const pages = import.meta.glob("./logic/*.ts");',
		/`import\.meta\.glob` imports every file a pattern matches/,
	),
	rejects(
		"an eager import.meta.glob of files outside the tool",
		"dynamic-import",
		'export const files = import.meta.glob("../../../../../packages/**", { eager: true, query: "?raw" });',
	),
	rejects("import.meta as a value", "global-access", "export const meta = import.meta;"),
	rejects(
		"a URL to a file outside the tool",
		"asset-url",
		'export const file = new URL("../../../../../package.json", import.meta.url);',
		/`\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/package\.json` is not a file of this tool/,
	),
	rejects(
		"a worker from a file outside the tool",
		"asset-url",
		'export const worker = new Worker(new URL("../../../../../apps/shell/src/main.tsx", import.meta.url), { type: "module" });',
	),
	rejects(
		"a worker from a unit test",
		"asset-url",
		'export const worker = new Worker(new URL("./logic/checksum.test.ts", import.meta.url), { type: "module" });',
	),
	rejects(
		"a URL to a file that is not in the tool",
		"asset-url",
		'export const worker = new Worker(new URL("./logic/worker.ts", import.meta.url), { type: "module" });',
	),
	rejects(
		"a URL built from a template",
		"asset-url",
		"export const icon = (name: string) => new URL(`./icons/$" + "{name}.ts`, import.meta.url);",
		/A computed path is not a file of this tool/,
	),
	rejects(
		"a URL outside the tool with a type assertion on import.meta.url",
		"asset-url",
		'export const file = new URL("../../../../../package.json", import.meta.url as string);',
	),
	rejects(
		"a URL outside the tool with a non-null assertion on import.meta.url",
		"asset-url",
		'export const file = new URL("../../../../../package.json", import.meta.url!);',
	),
	rejects(
		"a URL outside the tool with URL in parentheses",
		"asset-url",
		'export const file = new (URL)("../../../../../package.json", import.meta.url);',
	),
	rejects(
		"a URL outside the tool with a type assertion on the path",
		"asset-url",
		'export const file = new URL("../../../../../package.json" as string, (import.meta.url));',
		/`\.\.\/\.\.\/\.\.\/\.\.\/\.\.\/package\.json` is not a file of this tool/,
	),
	rejects(
		"a stored .constructor",
		"function-constructor",
		'const make = Math.max.constructor;\nexport const run = make("return 1");',
	),
	rejects(
		"a destructured constructor",
		"function-constructor",
		"export const { constructor: build } = Math.abs;",
	),
	rejects(
		"the constructor through Reflect.get",
		"function-constructor",
		'export const make = (fn: () => void) => Reflect.get(Object.getPrototypeOf(fn), "constructor");',
		/the text `"constructor"`/,
	),
	rejects(
		"the constructor through a property descriptor",
		"function-constructor",
		'export const make = (fn: () => void) =>\n\tObject.getOwnPropertyDescriptor(Object.getPrototypeOf(fn), "constructor");',
	),
	rejects(
		"the constructor named by a template",
		"function-constructor",
		"export const NAME = `constructor`;",
	),
	rejects(
		"the constructor named by joined text",
		"function-constructor",
		'export const NAME = "constr" + `uct$' + '{"or"}`;',
	),
	rejects(
		"the constructor as a computed member name",
		"function-constructor",
		'export const make = { ["constructor"]: 1 };',
	),
	rejects(
		"process through global",
		"node",
		"export const version = global.process.version;",
		/`process` is a Node API/,
	),
	rejects("storing global", "global-access", "export const scope = global;"),
	rejects(
		"setTimeout with a variable that holds a string",
		"string-timer",
		'const code = "refresh()";\nsetTimeout(code, 0);',
	),
	rejects(
		"setInterval with a string parameter",
		"string-timer",
		"export const later = (code: string) => setInterval(code, 10);",
	),
	rejects(
		"setTimeout with a string under a type assertion",
		"string-timer",
		'setTimeout("refresh()" as unknown as () => void, 0);',
	),
	rejects(
		"setTimeout with a string in parentheses",
		"string-timer",
		'setTimeout(("refresh()"), 0);',
	),
	rejects(
		"setTimeout with a variable whose string has a type assertion",
		"string-timer",
		'const code = "refresh()" as unknown as () => void;\nsetTimeout(code, 0);',
	),
	rejects(
		"innerHTML in an object given to Object.assign",
		"html-injection",
		"export const show = (el: Element, html: string) => Object.assign(el, { innerHTML: html });",
	),
	rejects(
		"innerHTML as a shorthand property",
		"html-injection",
		"export const props = (innerHTML: string) => ({ innerHTML });",
	),
	rejects(
		"innerHTML as a destructuring target",
		"html-injection",
		"export const show = (el: Element, parts: string[]) => {\n\t[el.innerHTML] = parts;\n};",
	),
	rejects(
		"setAttribute with an event attribute",
		"event-attribute",
		'export const arm = (el: Element) => el.setAttribute("onclick", "alert(1)");',
		/`onclick` attribute runs inline code/,
	),
	rejects(
		"setAttribute with srcdoc",
		"html-injection",
		'export const fill = (el: Element, html: string) => el.setAttribute("srcdoc", html);',
	),
	rejects(
		"setAttribute with a computed name",
		"event-attribute",
		'export const set = (el: Element, name: string) => el.setAttribute(name, "x");',
		/literal attribute name/,
	),
	rejects(
		"setAttribute with an event attribute behind a non-null assertion",
		"event-attribute",
		'export const arm = (el: Element) => el.setAttribute!("onclick", "alert(1)");',
	),
	rejects(
		"setAttribute with srcdoc and the method in parentheses",
		"html-injection",
		'export const fill = (el: Element, html: string) => (el.setAttribute)("srcdoc", html);',
	),
	rejects(
		"a script element behind a non-null assertion",
		"script-element",
		'export const tag = document.createElement!("script");',
	),
	rejects(
		"process.getBuiltinModule",
		"node",
		'export const fs = process.getBuiltinModule("node:fs");',
		/`process` is a Node API/,
	),
	rejects("require", "node", 'export const fs = require("node:fs");'),
	rejects("import.meta.dirname", "node", "export const here = import.meta.dirname;"),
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
		name: "a script tag with a slash instead of a space",
		rule: "security:malformed-html",
		file: HTML,
		message: /browsers may read the page differently/,
		apply: html((text) =>
			text.replace("</body>", '\t<script/src="https://evil.example/a.js"></script>\n\t</body>'),
		),
	},
	{
		name: "a script tag with a quote inside an unquoted value",
		rule: "security:malformed-html",
		file: HTML,
		apply: html((text) =>
			text.replace("</body>", '\t<script src=https://evil.example/a.js x=a"b></script>\n\t</body>'),
		),
	},
	{
		name: "a script after a comment that browsers end at once",
		rule: "security:inline-script",
		file: HTML,
		apply: html((text) =>
			text.replace("</body>", "\t<!--><script>window.x = 1;</script><!-- -->\n\t</body>"),
		),
	},
	{
		name: "a script after a comment closed with --!>",
		rule: "security:inline-script",
		file: HTML,
		apply: html((text) =>
			text.replace("</body>", "\t<!-- a --!><script>window.x = 1;</script>\n\t</body>"),
		),
	},
	{
		name: "a script after a style element that holds a comment opener",
		rule: "security:inline-script",
		file: HTML,
		apply: html((text) =>
			text.replace(
				"</head>",
				"\t<style><!-- </style><script>window.x = 1;</script><!-- -->\n\t</head>",
			),
		),
	},
	{
		name: "text inside the script that loads the tool",
		rule: "security:inline-script",
		file: HTML,
		message: /holds nothing between its tags/,
		apply: html((text) => text.replace("></script>", "><!-- start --></script>")),
	},
	{
		name: "a script after one that browsers read past its first closing tag",
		rule: "security:inline-script",
		file: HTML,
		message: /Inline `<script>` code is not allowed/,
		apply: html((text) =>
			text.replace(
				"></script>",
				'><!--<script></script><!--</script><script type="module">window.x = 1;</script>-->',
			),
		),
	},
	{
		name: "an iframe",
		rule: "security:html-element",
		file: HTML,
		message: /`<iframe>` is not allowed in index\.html/,
		apply: html((text) =>
			text.replace(
				"<body>",
				'<body>\n\t\t<iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></iframe>',
			),
		),
	},
	{
		name: "a srcdoc attribute",
		rule: "security:html-injection",
		file: HTML,
		apply: html((text) => text.replace('<div id="root">', '<div id="root" srcdoc="<b>x</b>">')),
	},
	{
		name: "a meta refresh",
		rule: "security:meta-refresh",
		file: HTML,
		apply: html((text) =>
			text.replace(
				"</head>",
				'\t<meta http-equiv="refresh" content="0;url=https://example.com" />\n\t</head>',
			),
		),
	},
	{
		name: "a script from a folder the checker does not read",
		rule: "security:external-source",
		file: HTML,
		message: /`src="\/dist\/hidden\.js"` is not the tool's entry/,
		apply: (repo) => {
			repo.write(tool("dist/hidden.js"), "window.x = 1;\n");
			html((text) => text.replace('src="/src/main.tsx"', 'src="/dist/hidden.js"'))(repo);
		},
	},
	{
		name: "a unit test loaded as a script",
		rule: "security:external-source",
		file: HTML,
		message: /`src="\/src\/main\.test\.tsx"` is not the tool's entry/,
		apply: (repo) => {
			repo.write(tool("src/main.test.tsx"), 'document.title = "loaded";\n');
			html((text) =>
				text.replace(
					"<script",
					'<script type="module" src="/src/main.test.tsx"></script>\n\t\t<script',
				),
			)(repo);
		},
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
		"a module worker from a file of the tool",
		(repo) => {
			repo.write(
				WORKER,
				'addEventListener("message", (event: MessageEvent<number>) => {\n\tpostMessage(event.data * 2);\n});\n',
			);
			stateCode(
				'export const worker = new Worker(new URL("../../model/render-worker.ts", import.meta.url), { type: "module" });',
			)(repo);
		},
	],
	[
		"locals, labels and shorthand properties named like window objects",
		stateCode(`export function place(top: number, parent: { left: number }): { top: number; left: number } {
	const frames = [top];
	let found = 0;
	opener: for (const frame of frames) {
		if (frame > 0) {
			found = frame;
			break opener;
		}
	}
	return { top: found, left: parent.left, ...{ top } };
}`),
	],
	[
		"String calls, fixed members of navigator and document passed on",
		stateCode(`declare const BUILD_ID: string;

export function describeValue(value: unknown, target: EventTarget = document): string {
	target.addEventListener("keydown", () => undefined);
	return \`\${String(value)} \${"clipboard" in navigator} \${navigator.onLine} \${BUILD_ID}\`;
}`),
	],
	[
		"class constructors, timers with function variables and safe attributes",
		stateCode(`class Counter {
	count: number;
	constructor(start: number) {
		this.count = start;
	}
}

type FrameWindow = HTMLIFrameElement["contentWindow"];

export function label(el: Element, wait: () => void, frame?: FrameWindow): number {
	const tick = () => wait();
	setTimeout(tick, 10);
	el.setAttribute("aria-label", frame === undefined ? "Count" : "Framed count");
	const { innerHTML, textContent } = el;
	return new Counter(innerHTML.length + (textContent ?? "").length).count;
}`),
	],
	[
		"text that only contains constructor and a member named global",
		stateCode(`export function describe(pattern: RegExp): string {
	return \`\${pattern.global} constructors, "constructor" \${"construct" + "ion"}\`;
}`),
	],
	[
		"import.meta.url and the build's own flags",
		stateCode("export const HERE = import.meta.url;\nexport const DEV = import.meta.env.DEV;"),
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
	[
		"a line break inside the script that loads the tool",
		html((text) => text.replace("></script>", ">\n\t\t</script>")),
	],
	[
		"a module worker with assertions around the parts of its URL",
		(repo) => {
			repo.write(WORKER, "postMessage(1);\n");
			stateCode(
				'export const worker = new Worker(new (URL)(`../../model/render-worker.ts`, import.meta.url as string), { type: "module" });',
			)(repo);
		},
	],
	[
		"the tool's own stylesheet, a style element and a < in the title",
		html((text) =>
			text
				.replace("<title>", "<title>1 < 2 and ")
				.replace(
					"</head>",
					'\t<link rel="stylesheet" href="/src/main.css" />\n\t\t<style>\n\t\t\tbody > div { margin: 0; }\n\t\t</style>\n\t</head>',
				),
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

	it("reports a global reached two ways on one line once", () => {
		const repo = exampleRepo();
		stateCode('export const socket = new window.WebSocket("x");')(repo);
		expect(repo.security()).toHaveLength(1);
	});

	it("reads a file in a folder named like build output", () => {
		const repo = exampleRepo();
		const hidden = `${INSPECT}/logic/dist/worker.ts`;
		repo.write(hidden, 'export const load = () => fetch("/x");\n');
		expect(repo.security()).toContainEqual(
			expect.objectContaining({ rule: "security:network", file: hidden }),
		);
	});

	it("scans only the tools of the given paths", () => {
		const repo = exampleRepo();
		repo.write("tools/other/src/main.tsx", 'export const load = () => fetch("/x");\n');
		stateCode("export const run = (text: string) => eval(text);")(repo);
		const all = checkSecurity(repo.root);
		const other = checkSecurity(repo.root, { paths: ["tools/other"] });
		const feature = checkSecurity(repo.root, { paths: [INSPECT] });
		expect(all.findings.map((item) => item.rule)).toEqual(["security:eval", "security:network"]);
		expect(other.findings.map((item) => item.rule)).toEqual(["security:network"]);
		expect(other.filesChecked).toBe(1);
		expect(feature.findings.map((item) => item.rule)).toEqual(["security:eval"]);
		expect(feature.filesChecked).toBeLessThan(all.filesChecked);
	});
});
