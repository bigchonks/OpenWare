import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { ts } from "ts-morph";
import { expect } from "vitest";

// The checks of a browser tool's phone parts (docs/styling.md#phones), which the validation test of
// each project's phone bug calls. A session has no interface to ask, so they read the source of the
// interface: whether it is made of the parts that become a phone's, and drags with a finger. Whether
// it then fits a phone, the winner check measures (docs/validation.md#on-a-phone).

const MENU_BAR = "The menus are in one .menu-bar with an id and popover";
const PARTS = {
	menus: `${MENU_BAR}, and a .menu-bar__open button has that id as its popovertarget`,
	toolbar: "The tools are in a .toolbar, which becomes one row that is swiped",
	panel: "A panel the person opens and closes is a .side-panel--closable, which covers the tool",
	several: "The Select Several toggle has the class .touch-only",
};
export type PhonePart = keyof typeof PARTS;

function files(dir: string, ending: RegExp): string[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return files(path, ending);
		return ending.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
	});
}

/** One element: its class names, however they are put together, and its other attributes. */
interface Element {
	classes: Set<string>;
	attributes: Map<string, string>;
}

function words(node: ts.Node): string[] {
	if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node))
		return node.text.split(/\s+/);
	return node.getChildren().flatMap(words);
}

function element(attributes: ts.JsxAttributes): Element {
	const found: Element = { classes: new Set(), attributes: new Map() };
	for (const each of attributes.properties.filter(ts.isJsxAttribute)) {
		const { name, initializer: value } = each;
		const plain = value && ts.isStringLiteral(value) ? value.text : (value?.getText() ?? "");
		found.attributes.set(name.getText(), plain);
		if (value === undefined || !/^class(List)?$/.test(name.getText())) continue;
		for (const word of words(value)) found.classes.add(word);
	}
	return found;
}

function elements(path: string, text: string): Element[] {
	const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
	const found: Element[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isJsxOpeningLikeElement(node)) found.push(element(node.attributes));
		ts.forEachChild(node, visit);
	};
	visit(source);
	return found;
}

function hasPart(part: PhonePart, all: Element[]): boolean {
	const withClass = (name: string) => all.filter(({ classes }) => classes.has(name));
	if (part === "toolbar") return withClass("toolbar").length > 0;
	if (part === "panel") return withClass("side-panel--closable").length > 0;
	if (part === "several") return withClass("touch-only").length > 0;
	const opened = withClass("menu-bar__open").map(({ attributes }) =>
		attributes.get("popovertarget"),
	);
	return withClass("menu-bar").some(({ attributes }) => {
		const id = attributes.get("id");
		return id !== undefined && attributes.has("popover") && opened.includes(id);
	});
}

/** What the source of the tool in the folder `tool` lacks for a phone. */
export function phonePartProblems(tool: string, parts: readonly PhonePart[]): string[] {
	const src = join(tool, "src");
	const code = files(src, /\.tsx?$/).map((path) => ({ path, text: readFileSync(path, "utf8") }));
	const all = code
		.filter(({ path }) => path.endsWith(".tsx"))
		.flatMap(({ path, text }) => elements(path, text));
	const missing = parts.filter((part) => !hasPart(part, all)).map((part) => `${PARTS[part]}.`);
	const mouse = code
		.filter(({ text }) => /\bon(:|[A-Z]?)mousemove\b|["'`]mousemove["'`]/i.test(text))
		.map(
			({ path }) => `${relative(tool, path)} follows mousemove; a finger only sends pointermove.`,
		);
	const drags = code.some(({ text }) => /pointermove/i.test(text));
	const styled = [...files(src, /\.css$/), ...code.map(({ path }) => path)].some((path) =>
		readFileSync(path, "utf8").includes("touch-action"),
	);
	const scrolls =
		drags && !styled ? ["Nothing dragged has touch-action: none, so it scrolls."] : [];
	return [...missing, ...mouse, ...scrolls];
}

/** Expects the tool in the folder `tool` to be made of the parts that work on a phone. */
export function expectPhoneParts(tool: string, parts: readonly PhonePart[]): void {
	const left = phonePartProblems(tool, parts).join("\n");
	expect(left, `The tool is not made for a phone yet (docs/styling.md, Phones):\n${left}`).toBe("");
}
