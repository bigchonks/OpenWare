import { readFileSync } from "node:fs";
import { themeFor } from "@openware/tool-sdk/theme";
import { afterAll, describe, expect, it } from "vitest";
import { blankComments, cssDeclarations } from "../src/check/css.ts";
import { checkStructure } from "../src/check/index.ts";
import {
	cleanupRepos,
	exampleRepo,
	expected,
	findingsAfter,
	type MisplacedChange,
	type Repo,
	tool,
} from "./helpers.ts";

const MAIN_CSS = tool("src/main.css");
const UI = tool("src/features/inspect/ui");
const PANEL_CSS = `${UI}/inspect-panel.css`;
const SWATCH = `${UI}/swatch.tsx`;

function css(path: string, text: string): MisplacedChange["apply"] {
	return (repo) => repo.edit(path, (current) => `${current}\n${text}\n`);
}

const INDEX_HTML = tool("index.html");

function inHead(markup: string): MisplacedChange["apply"] {
	return (repo) =>
		repo.edit(INDEX_HTML, (text) => text.replace("</head>", `\t${markup}\n\t</head>`));
}

function onBody(attribute: string): MisplacedChange["apply"] {
	return (repo) => repo.edit(INDEX_HTML, (text) => text.replace("<body>", `<body ${attribute}>`));
}

function component(jsx: string): MisplacedChange["apply"] {
	return (repo) =>
		repo.write(SWATCH, `export function Swatch(props: { on: boolean }) {\n\treturn ${jsx};\n}\n`);
}

const COLORS: MisplacedChange[] = [
	{
		name: "a hex colour in main.css",
		rule: "style-color-literal",
		file: MAIN_CSS,
		message: /`#1b1b1b` in `background` is a colour literal/,
		apply: css(MAIN_CSS, ".toolbar {\n\tbackground: #1b1b1b;\n}"),
	},
	{
		name: "rgb() in a component stylesheet",
		rule: "style-color-literal",
		file: PANEL_CSS,
		message: /`rgb\(\)` in `box-shadow`/,
		apply: css(PANEL_CSS, ".inspect-panel {\n\tbox-shadow: 0 1px 2px rgb(0 0 0 / 0.4);\n}"),
	},
	{
		name: "a named colour in a border",
		rule: "style-color-literal",
		file: PANEL_CSS,
		message: /`red` in `border`/,
		apply: css(PANEL_CSS, ".inspect-panel {\n\tborder: 1px solid red;\n}"),
	},
	{
		name: "oklch() in a custom property",
		rule: "style-color-literal",
		file: MAIN_CSS,
		message: /`oklch\(\)` in `--brand`/,
		apply: css(MAIN_CSS, ":root {\n\t--brand: oklch(60% 0.2 250);\n}"),
	},
	{
		name: "a system colour",
		rule: "style-color-literal",
		file: MAIN_CSS,
		message: /`Canvas` in `background-color`/,
		apply: css(MAIN_CSS, "main {\n\tbackground-color: Canvas;\n}"),
	},
	{
		name: "a literal inside color-mix()",
		rule: "style-color-literal",
		file: MAIN_CSS,
		message: /`white` in `background`/,
		apply: css(
			MAIN_CSS,
			"main {\n\tbackground: color-mix(in srgb, var(--openware-bg), white 10%);\n}",
		),
	},
	{
		name: "a hex colour in a JSX style object",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`#ff0000` in `color`/,
		apply: component('<span style={{ color: "#ff0000" }} />'),
	},
	{
		name: "a named colour in a JSX style string",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`navy` in `background`/,
		apply: component('<span style="background: navy" />'),
	},
	{
		name: "a colour in one branch of a conditional style",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`white` in `background-color`/,
		apply: component(
			'<span style={{ "background-color": props.on ? "var(--openware-accent)" : "white" }} />',
		),
	},
	{
		name: "a colour in one branch of a conditional style object",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`red` in `color`/,
		apply: component('<span style={props.on ? { color: "red" } : {}} />'),
	},
	{
		name: "a colour in a style object behind &&",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`#fff` in `background`/,
		apply: component('<span style={props.on && { background: "#fff" }} />'),
	},
	{
		name: "a hex colour in an SVG fill attribute",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`#ff0000` in `fill` is a colour literal/,
		apply: component('<svg viewBox="0 0 8 8" fill="#ff0000"><path d="M0 0h8v8H0z" /></svg>'),
	},
	{
		name: "a named colour in an SVG stroke attribute",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`red` in `stroke`/,
		apply: component('<svg viewBox="0 0 8 8"><path d="M0 0h8" stroke="red" /></svg>'),
	},
	{
		name: "a colour in one branch of a conditional SVG fill",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`#f00` in `fill`/,
		apply: component(
			'<svg viewBox="0 0 8 8"><circle r="4" attr:fill={props.on ? "#f00" : "none"} /></svg>',
		),
	},
	{
		name: "a colour in a gradient stop",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`rgb\(\)` in `stop-color`/,
		apply: component(
			'<svg viewBox="0 0 8 8"><linearGradient id="fade"><stop stop-color="rgb(0 0 0)" /></linearGradient></svg>',
		),
	},
	{
		name: "an unknown token in an SVG fill attribute",
		rule: "style-unknown-token",
		file: SWATCH,
		apply: component(
			'<svg viewBox="0 0 8 8" fill="var(--openware-nope)"><path d="M0 0h8" /></svg>',
		),
	},
	{
		name: "a named colour in a backdrop filter",
		rule: "style-color-literal",
		file: MAIN_CSS,
		message: /`black` in `backdrop-filter`/,
		apply: css(MAIN_CSS, "dialog {\n\tbackdrop-filter: drop-shadow(0 0 4px black);\n}"),
	},
	{
		name: "a named colour in a prefixed text stroke",
		rule: "style-color-literal",
		file: MAIN_CSS,
		message: /`red` in `-webkit-text-stroke`/,
		apply: css(MAIN_CSS, "h1 {\n\t-webkit-text-stroke: 1px red;\n}"),
	},
	{
		name: "a hex colour in a style element of index.html",
		rule: "style-color-literal",
		file: INDEX_HTML,
		message: /`#ffffff` in `background`/,
		apply: inHead("<style>\n\t\tbody { background: #ffffff; }\n\t</style>"),
	},
	{
		name: "a hex colour in a style element after a comment that browsers end at once",
		rule: "style-color-literal",
		file: INDEX_HTML,
		message: /`#ffffff` in `background`/,
		apply: inHead("<!--><style>body { background: #ffffff; }</style><!-- -->"),
	},
	{
		name: "a hex colour in a style element after a script that browsers read past its first closing tag",
		rule: "style-color-literal",
		file: INDEX_HTML,
		message: /`#ffffff` in `background`/,
		apply: (repo) =>
			repo.edit(INDEX_HTML, (text) =>
				text.replace(
					"></script>",
					"><!--<script></script><!--</script><style>body { background: #ffffff; }</style>-->",
				),
			),
	},
	{
		name: "a colour written with a character reference in a style attribute of index.html",
		rule: "style-color-literal",
		file: INDEX_HTML,
		message: /`#fff` in `color`/,
		apply: onBody('style="color: &#35;fff"'),
	},
	{
		name: "a camelCase style property with hsl()",
		rule: "style-color-literal",
		file: SWATCH,
		message: /`hsl\(\)` in `border-color`/,
		apply: component('<span style={{ borderColor: "hsl(0 0% 50%)" }} />'),
	},
];

const FONTS: MisplacedChange[] = [
	{
		name: "a font family of its own",
		rule: "style-font",
		file: MAIN_CSS,
		message: /`font-family: "Inter", sans-serif` sets a font of its own/,
		apply: css(MAIN_CSS, 'h1 {\n\tfont-family: "Inter", sans-serif;\n}'),
	},
	{
		name: "a token family with a fallback font",
		rule: "style-font",
		file: MAIN_CSS,
		message: /var\(--openware-font-sans\)/,
		apply: css(MAIN_CSS, "h1 {\n\tfont-family: var(--openware-font-sans), Arial;\n}"),
	},
	{
		name: "a font size in pixels",
		rule: "style-font",
		file: PANEL_CSS,
		message: /`14px` in `font-size` is not on the type scale/,
		apply: css(PANEL_CSS, ".inspect-panel th {\n\tfont-size: 14px;\n}"),
	},
	{
		name: "a font size in rem inside calc()",
		rule: "style-font",
		file: PANEL_CSS,
		message: /`1rem` in `font-size`/,
		apply: css(PANEL_CSS, ".inspect-panel th {\n\tfont-size: calc(1rem + 2%);\n}"),
	},
	{
		name: "a font size keyword",
		rule: "style-font",
		file: PANEL_CSS,
		message: /`small` in `font-size`/,
		apply: css(PANEL_CSS, ".inspect-panel th {\n\tfont-size: small;\n}"),
	},
	{
		name: "a font shorthand with its own family",
		rule: "style-font",
		file: MAIN_CSS,
		message: /`Georgia` in `font`/,
		apply: css(MAIN_CSS, "h1 {\n\tfont: bold var(--openware-font-size-lg) Georgia;\n}"),
	},
	{
		name: "a font shorthand with a size from another token",
		rule: "style-font",
		file: MAIN_CSS,
		message: /`--openware-space-6` in `font`/,
		apply: css(MAIN_CSS, "h1 {\n\tfont: var(--openware-space-6) var(--openware-font-sans);\n}"),
	},
	{
		name: "a web font",
		rule: "style-font",
		file: MAIN_CSS,
		message: /font-family: "Brand"/,
		apply: css(MAIN_CSS, '@font-face {\n\tfont-family: "Brand";\n\tsrc: url(brand.woff2);\n}'),
	},
	{
		name: "a font of its own in a style element of index.html",
		rule: "style-font",
		file: INDEX_HTML,
		message: /font-family: "Comic Sans MS"/,
		apply: inHead('<style>body { font-family: "Comic Sans MS"; }</style>'),
	},
	{
		name: "a font size in a JSX style object",
		rule: "style-font",
		file: SWATCH,
		message: /`12px` in `font-size`/,
		apply: component('<span style={{ "font-size": "12px" }} />'),
	},
];

const TOKENS: MisplacedChange[] = [
	{
		name: "a misspelt token",
		rule: "style-unknown-token",
		file: MAIN_CSS,
		message: /`--openware-acent` is not a theme token.*Did you mean `--openware-accent`\?/,
		apply: css(MAIN_CSS, "a {\n\tcolor: var(--openware-acent);\n}"),
	},
	{
		name: "a token that does not exist",
		rule: "style-unknown-token",
		file: PANEL_CSS,
		message: /`--openware-brand-gradient` is not a theme token/,
		apply: css(PANEL_CSS, ".inspect-panel {\n\tbackground: var(--openware-brand-gradient);\n}"),
	},
	{
		name: "an unknown token in a JSX style",
		rule: "style-unknown-token",
		file: SWATCH,
		message: /`--openware-colour`/,
		apply: component('<span style={{ color: "var(--openware-colour)" }} />'),
	},
	{
		name: "!important in a stylesheet",
		rule: "style-important",
		file: MAIN_CSS,
		message: /`!important` overrides the cascade/,
		apply: css(MAIN_CSS, "button {\n\tpadding: 0 ! important;\n}"),
	},
	{
		name: "!important in a JSX style",
		rule: "style-important",
		file: SWATCH,
		apply: component('<span style="margin: 0 !important" />'),
	},
	{
		name: "!important in a style attribute of index.html",
		rule: "style-important",
		file: INDEX_HTML,
		apply: onBody("style='background: var(--openware-bg) !important'"),
	},
	{
		name: "a manifest without ui.theme",
		rule: "style-theme",
		file: tool("tool.yaml"),
		message: /does not declare `ui\.theme`/,
		apply: (repo) => repo.edit(tool("tool.yaml"), (text) => text.replace("  - ui.theme\n", "")),
	},
];

afterAll(cleanupRepos);

describe.each([
	["colours", COLORS],
	["fonts", FONTS],
	["tokens, !important and the theme", TOKENS],
])("rejects style changes: %s", (_group, changes) => {
	it.each(changes.map((change) => [change.name, change] as const))("%s", (_name, change) => {
		expect(findingsAfter(change)).toContainEqual(expected(change));
	});
});

const ACCEPTED_CSS = `/* Colours such as #fff, red or rgb(0 0 0) in comments are fine. */
#toolbar,
[data-tone="red"] {
	background: var(--openware-surface);
	color: var(--openware-text);
	border: 1px solid transparent;
	outline-color: currentColor;
	fill: currentColor;
	box-shadow: var(--openware-shadow-small);
}

.row:hover {
	background: color-mix(in oklch, var(--openware-accent) 12%, transparent);
	color: inherit;
}

.icon::before {
	content: "#fff; red }";
	background-image: url(data:image/svg+xml;utf8,<svg%20fill='%23fff'/>);
	mask-image: url("#shape");
}

.grid {
	grid-template-areas: "tan gold";
	grid-area: tan;
	animation-name: red;
	font-size: 0.875em;
}

h1 {
	font: var(--openware-font-weight-bold) var(--openware-font-size-xl) / var(--openware-line-height-tight)
		var(--openware-font-sans);
}

code {
	font-family: var(--openware-font-mono);
	font-size: calc(var(--openware-font-size-sm) * 1.1);
}

button {
	font: inherit;
	font-size: 90%;
}

h2 {
	font: oblique 10deg semi-condensed var(--openware-font-size-md) / var(--openware-line-height)
		var(--openware-font-sans);
}

@media (prefers-color-scheme: dark) and (min-width: 40em) {
	.grid {
		gap: var(--openware-space-4);
	}
}
`;

const RUNTIME_STYLES = `export function Swatch(props: { tone: string; size: number; color: string }) {
	return (
		<span
			style={{
				width: \`\${props.size}px\`,
				color: props.color,
				background: \`var(--openware-\${props.tone})\`,
				"font-size": \`\${props.size}em\`,
				"font-family": "var(--openware-font-mono)",
			}}
		/>
	);
}
`;

const TEST_STYLES = `import { render } from "@solidjs/testing-library";
import { expect, it } from "vitest";
import { InspectPanel } from "./inspect-panel.tsx";

it("is a function", () => {
	render(() => <div style={{ color: "red", "font-family": "Arial" }} />);
	expect(typeof InspectPanel).toBe("function");
});
`;

const HARMLESS: [string, (repo: Repo) => void][] = [
	[
		"tokens, keywords and colour-like text in comments, strings and selectors",
		(repo) => repo.write(MAIN_CSS, ACCEPTED_CSS),
	],
	[
		"every token the SDK theme defines",
		(repo) => {
			const names = new Set([
				...Object.keys(themeFor("light").tokens),
				...Object.keys(themeFor("dark").tokens),
			]);
			const lines = [...names].map((name, index) => `\t--t${index}: var(--openware-${name});`);
			repo.write(MAIN_CSS, `:root {\n${lines.join("\n")}\n}\n`);
		},
	],
	["inline styles computed at runtime", (repo) => repo.write(SWATCH, RUNTIME_STYLES)],
	[
		"token styles in index.html, and colours in its comments",
		(repo) => {
			inHead("<!-- <style>body { color: red; }</style> -->")(repo);
			inHead("<style>body { background: var(--openware-bg); }</style>")(repo);
			onBody('style="color: var(--openware-text)"')(repo);
		},
	],
	[
		"token styles in both branches of a condition",
		component(
			'<span style={(props.on ? { color: "var(--openware-accent)" } : { color: "inherit" }) as never} />',
		),
	],
	[
		"SVG attributes that take the text colour, a token, a gradient or no paint",
		component(`(
		<svg viewBox="0 0 8 8" fill="none" stroke="currentColor" color="var(--openware-accent)">
			<linearGradient id="fade">
				<stop stop-color="var(--openware-accent)" />
			</linearGradient>
			<path d="M0 0h8v8H0z" fill="url(#fade)" stroke={props.on ? "currentColor" : "none"} />
			<circle r="2" fill="var(--openware-text)">
				<animate attributeName="r" from="1" to="2" dur="1s" fill="freeze" />
			</circle>
		</svg>
	)`),
	],
	[
		"a fill prop of a component",
		(repo) => {
			repo.write(
				`${UI}/meter.tsx`,
				"export function Meter(props: { fill: string }) {\n\treturn <span>{props.fill}</span>;\n}\n",
			);
			repo.write(
				SWATCH,
				'import { Meter } from "./meter.tsx";\n\nexport function Swatch() {\n\treturn <Meter fill="red" />;\n}\n',
			);
		},
	],
	[
		"literal styles in a unit test",
		(repo) => repo.write(`${UI}/inspect-panel.test.tsx`, TEST_STYLES),
	],
];

describe("accepted styles", () => {
	it.each(HARMLESS)("accepts %s", (_name, apply) => {
		const repo = exampleRepo();
		apply(repo);
		expect(repo.findings()).toEqual([]);
	});

	it("accepts Openware stylesheet that every tool inherits", () => {
		const repo = exampleRepo();
		const openware = readFileSync(
			new URL("../../tool-sdk/styles/openware.css", import.meta.url),
			"utf8",
		);
		repo.write(PANEL_CSS, openware);
		// On a phone it has to win over a tool's own rules, and its fields are 16px, whatever the type
		// scale, since iPhones zoom into smaller ones. The names of the people in a shared document
		// are small and white on each person's own colour, the same in both themes.
		const allowed = [
			"`16px` in `font-size`",
			"`#ffffff` in `color`",
			"`11px` in `font`",
			"`10px` in `font`",
		];
		const style = repo
			.findings()
			.filter(({ rule }) => rule.startsWith("style-") && rule !== "style-important")
			.filter(({ message }) => !allowed.some((start) => message.startsWith(start)));
		expect(style).toEqual([]);
	});

	it("reports the line of each problem", () => {
		const repo = exampleRepo();
		repo.write(
			PANEL_CSS,
			"/* first\n   second */\n.a {\n\tcolor: var(--openware-text);\n\tbackground:\n\t\t#fff;\n}\n",
		);
		repo.write(
			SWATCH,
			'export function Swatch() {\n\treturn (\n\t\t<span\n\t\t\tstyle={{\n\t\t\t\t"font-size": "1rem",\n\t\t\t}}\n\t\t/>\n\t);\n}\n',
		);
		expect(repo.findings()).toEqual([
			expect.objectContaining({ rule: "style-color-literal", file: PANEL_CSS, line: 6 }),
			expect.objectContaining({ rule: "style-font", file: SWATCH, line: 5 }),
		]);
	});

	it("reports the line of each problem in index.html", () => {
		const repo = exampleRepo();
		inHead("<style>\n\t\tbody {\n\t\t\tcolor: red;\n\t\t}\n\t</style>")(repo);
		onBody('style="font-size: 13px"')(repo);
		expect(repo.findings()).toEqual([
			expect.objectContaining({ rule: "style-color-literal", file: INDEX_HTML, line: 10 }),
			expect.objectContaining({ rule: "style-font", file: INDEX_HTML, line: 14 }),
		]);
	});

	it("accepts style findings listed in the baseline", () => {
		const repo = exampleRepo();
		repo.edit(MAIN_CSS, (text) => `${text}\nmain {\n\tcolor: #333;\n\tbackground: #eee;\n}\n`);
		repo.write(
			"structure-baseline.yaml",
			`entries:\n  - { rule: style-color-literal, file: ${MAIN_CSS}, count: 2 }\n`,
		);
		expect(checkStructure(repo.root)).toMatchObject({ findings: [], baselined: 2 });
	});

	it("switches the style rules off without a style section", () => {
		const repo = exampleRepo();
		repo.edit(MAIN_CSS, (text) => `${text}\nmain {\n\tcolor: #333;\n}\n`);
		repo.edit("structure.yaml", (text) => text.replace(/^style:\n(?: {2}.*\n)*/m, ""));
		expect(repo.findings()).toEqual([]);
	});
});

describe("CSS scanning", () => {
	it("blanks comments but keeps strings, offsets and line breaks", () => {
		const text = 'a { content: "/* not a comment */"; } /* red\n; */ b {}';
		const blank = blankComments(text);
		expect(blank).toHaveLength(text.length);
		expect(blank).toContain('"/* not a comment */"');
		expect(blank).not.toContain("red");
		expect(blank.split("\n")).toHaveLength(2);
	});

	it("finds declarations, not selectors or at-rule preludes", () => {
		const text =
			'@import "x.css";\n@media (min-width: 1px) {\n\ta:hover { color: red; background: url(a;b) }\n}\n.b{--Brand:1;content:";{}"}';
		const found = cssDeclarations(text).map(({ property, value }) => [property, value.trim()]);
		expect(found).toEqual([
			["color", "red"],
			["background", "url(a;b)"],
			["--Brand", "1"],
			["content", '";{}"'],
		]);
	});

	it("reads the rules after a stray closing brace", () => {
		const text = ".b { color: var(--openware-text) } }\n.c { margin: 0 }\n.d { color: blue }";
		const found = cssDeclarations(text).map(({ property, value }) => [property, value.trim()]);
		expect(found).toContainEqual(["color", "blue"]);
	});

	it("reads the contents of a style attribute", () => {
		const found = cssDeclarations("COLOR: red; font-size: 1em", true);
		expect(found.map(({ property, value }) => [property, value.trim()])).toEqual([
			["color", "red"],
			["font-size", "1em"],
		]);
	});
});
