import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { ts } from "ts-morph";
import { expect } from "vitest";
import list from "../../packages/tool-sdk/src/languages.json" with { type: "json" };

// The checks of a tool's text (docs/languages.md), which the validation tests of every project's
// languages feature call. They read the files of the tool in the folder they are given: its
// catalogs, one for each of Openware's languages in its locales folder, and the source of its
// interface. Each returns the problems it found, by file, so a test can show them all at once.

const SOURCE = list.source;
const CODES = list.languages.map((each) => each.code);

/** A text, or its plural forms by category. */
type Entry = string | Record<string, string>;
type Catalog = Record<string, Entry>;

const PLACE = /\{\w+\}/g;
const LETTERS = /\p{L}{2,}/u;

/** The characters only a language's own script has, by the script's name in the list. */
const SCRIPTS: Record<string, RegExp> = {
	cyrillic: /\p{Script=Cyrillic}/u,
	arabic: /\p{Script=Arabic}/u,
	devanagari: /\p{Script=Devanagari}/u,
	thai: /\p{Script=Thai}/u,
	han: /\p{Script=Han}/u,
	japanese: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u,
	hangul: /\p{Script=Hangul}/u,
};

/** Of a catalog's texts with words in them, the share another language may leave as they are in
 * the source: names, units and formats read the same everywhere, most words do not. */
const SAME_AS_SOURCE = 0.5;
/** The share of them a language with a script of its own may leave without a letter of it. */
const NOT_IN_SCRIPT = 0.2;

function folder(tool: string): string {
	return join(tool, "locales");
}

/** The catalog of `code`, or the problem reading it. */
function read(tool: string, code: string): Catalog | string {
	const path = join(folder(tool), `${code}.json`);
	if (!existsSync(path)) return "the file is missing";
	try {
		const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
		const flat = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed);
		return flat ? (parsed as Catalog) : "it is not an object of texts by key";
	} catch (error) {
		return `it is not JSON: ${(error as Error).message}`;
	}
}

function forms(entry: Entry): string[] {
	return typeof entry === "string" ? [entry] : Object.values(entry);
}

function places(text: string): string {
	return [...new Set(text.match(PLACE) ?? [])].sort().join(" ");
}

/** What is wrong with one text of a language beside the source's text for the key. */
function entryProblem(entry: Entry | undefined, source: Entry): string | undefined {
	if (entry === undefined) return "is missing";
	if (typeof entry !== typeof source) {
		return typeof source === "string" ? "must be one text" : "must give plural forms";
	}
	const texts = forms(entry);
	if (texts.some((text) => typeof text !== "string" || text.trim() === "")) return "is empty";
	if (typeof entry !== "string" && entry.other === undefined) return 'has no "other" form';
	const wanted = places(forms(source).join(" "));
	const wrong = texts.find((text) => places(text) !== wanted && places(text) !== "");
	const none = typeof entry === "string" && places(entry) !== wanted;
	if (wrong !== undefined || none) return `must keep the places ${wanted || "(none)"}`;
	return undefined;
}

/** A few of `found`, and how many more there are. */
function some(found: string[]): string {
	const more = found.length > 8 ? `, and ${found.length - 8} more` : "";
	return found.slice(0, 8).join(", ") + more;
}

/**
 * The problems of the tool's catalogs: a language of Openware with no file, a file that is not a
 * catalog, a key the source has and a language lacks or the other way round, an empty text, and a
 * text that drops or invents a `{place}`.
 */
export function catalogProblems(tool: string): string[] {
	const source = read(tool, SOURCE);
	if (typeof source === "string") return [`locales/${SOURCE}.json: ${source}`];
	const keys = Object.keys(source);
	const bad = keys.filter((key) => entryProblem(source[key], source[key] as Entry) !== undefined);
	const problems =
		bad.length > 0 ? [`locales/${SOURCE}.json: empty or malformed: ${some(bad)}`] : [];
	if (keys.length === 0) problems.push(`locales/${SOURCE}.json: it has no texts`);
	const others = existsSync(folder(tool)) ? readdirSync(folder(tool)) : [];
	const unknown = others.filter((name) => !CODES.includes(name.replace(/\.json$/, "")));
	if (unknown.length > 0)
		problems.push(`locales: not one of Openware's languages: ${some(unknown)}`);
	for (const code of CODES.filter((each) => each !== SOURCE)) {
		const catalog = read(tool, code);
		if (typeof catalog === "string") {
			problems.push(`locales/${code}.json: ${catalog}`);
			continue;
		}
		const wrong = keys.flatMap((key) => {
			const problem = entryProblem(catalog[key], source[key] as Entry);
			return problem === undefined ? [] : [`${key} ${problem}`];
		});
		const extra = Object.keys(catalog).filter((key) => !(key in source));
		if (wrong.length > 0) problems.push(`locales/${code}.json: ${some(wrong)}`);
		if (extra.length > 0) problems.push(`locales/${code}.json: not in the source: ${some(extra)}`);
	}
	return problems;
}

/**
 * The languages whose catalog is not a translation: one written in the Latin script that leaves
 * more than half of the source's worded texts as they are, or one with a script of its own with
 * more than a fifth of them holding no letter of it.
 */
export function translationProblems(tool: string): string[] {
	const source = read(tool, SOURCE);
	if (typeof source === "string") return [`locales/${SOURCE}.json: ${source}`];
	const worded = Object.keys(source).filter((key) =>
		LETTERS.test(forms(source[key] as Entry)[0] ?? ""),
	);
	return list.languages.flatMap((language) => {
		const catalog = read(tool, language.code);
		if (language.code === SOURCE || typeof catalog === "string" || worded.length === 0) return [];
		const text = (from: Catalog, key: string) => forms(from[key] ?? "").join(" ");
		const script = SCRIPTS[language.script];
		const left = worded.filter((key) =>
			script === undefined
				? text(catalog, key) === text(source, key)
				: !script.test(text(catalog, key)),
		);
		const allowed = script === undefined ? SAME_AS_SOURCE : NOT_IN_SCRIPT;
		if (left.length <= worded.length * allowed) return [];
		const how =
			script === undefined
				? "are the source's text unchanged"
				: `have no ${language.script} letter`;
		return [
			`locales/${language.code}.json: ${left.length} of ${worded.length} texts ${how}, such as ${some(left)}`,
		];
	});
}

function files(dir: string, ending: string): string[] {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return files(path, ending);
		return entry.name.endsWith(ending) && !entry.name.includes(".test.") ? [path] : [];
	});
}

/** The attributes of an element whose value a person reads or hears. */
const READ = new Set(["aria-label", "aria-description", "title", "placeholder", "alt", "label"]);

/** The fixed texts in an expression an element shows: its string and template parts, through
 * the choices and joins around them. A call's arguments are its own business, so `t("key")` and
 * a command's id are not text. */
function shownTexts(node: ts.Node): ts.Node[] {
	if (ts.isStringLiteralLike(node)) return LETTERS.test(node.text) ? [node] : [];
	if (ts.isTemplateExpression(node)) {
		const fixed = [node.head, ...node.templateSpans.map((span) => span.literal)];
		const worded = fixed.some((part) => LETTERS.test(part.text));
		return [
			...(worded ? [node] : []),
			...node.templateSpans.flatMap((span) => shownTexts(span.expression)),
		];
	}
	if (ts.isConditionalExpression(node)) {
		return [...shownTexts(node.whenTrue), ...shownTexts(node.whenFalse)];
	}
	if (ts.isBinaryExpression(node)) return [...shownTexts(node.left), ...shownTexts(node.right)];
	if (ts.isParenthesizedExpression(node)) return shownTexts(node.expression);
	return [];
}

/** The fixed texts one node of a .tsx file shows: text between tags, and in the attributes and
 * expressions a person reads. */
function fixedAt(node: ts.Node): ts.Node[] {
	// An entity such as &mdash; is a sign, not a word.
	if (ts.isJsxText(node)) return LETTERS.test(node.text.replace(/&#?\w+;/g, "")) ? [node] : [];
	if (ts.isJsxExpression(node) && node.expression !== undefined) {
		const attribute = ts.isJsxAttribute(node.parent) ? node.parent.name.getText() : undefined;
		return attribute === undefined || READ.has(attribute) ? shownTexts(node.expression) : [];
	}
	if (ts.isJsxAttribute(node) && READ.has(node.name.getText())) {
		const value = node.initializer;
		const worded = value !== undefined && ts.isStringLiteral(value) && LETTERS.test(value.text);
		return worded ? [value] : [];
	}
	return [];
}

/** The fixed texts of one .tsx file, each with its line. */
function fixedInTsx(path: string): { line: number; text: string }[] {
	const text = readFileSync(path, "utf8");
	const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
	const found: ts.Node[] = [];
	const visit = (node: ts.Node): void => {
		found.push(...fixedAt(node));
		ts.forEachChild(node, visit);
	};
	visit(source);
	return found.map((node) => ({
		line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
		text: node.getText().trim().replace(/\s+/g, " ").slice(0, 60),
	}));
}

/** The calls of a native tool that show their text argument: Openware's controls, their
 * builders and a form's rows, and the toolkit's own labels. */
const SHOWS =
	/(?:\bui::\w+|\b(?:Number|Slider|TextField|RichText)::new|\bform\s*\.\s*\w+|\.\s*(?:label|heading|strong|small|weak|monospace|on_hover_text|on_disabled_hover_text|selected_text))\s*\(\s*(?:[\w.&:]+\s*,\s*){0,2}"((?:\\.|[^"\\])*)"/g;

/** The fixed texts of one .rs file, outside its comments and its tests. */
function fixedInRust(path: string): { line: number; text: string }[] {
	const whole = readFileSync(path, "utf8");
	const tests = whole.search(/#\[cfg\(test\)\]/);
	const code = (tests < 0 ? whole : whole.slice(0, tests)).replace(
		/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"/g,
		(found) => (found.startsWith('"') ? found : found.replace(/[^\n]/g, " ")),
	);
	return [...code.matchAll(SHOWS)]
		.filter((call) => LETTERS.test(call[1] ?? ""))
		.map((call) => ({
			line: code.slice(0, call.index).split("\n").length,
			text: `"${call[1]}"`,
		}));
}

/**
 * The texts the tool's interface shows that are written into its source, where a text has to
 * come from the catalog: `t("key")`. A browser tool's are the text between its tags and in the
 * attributes a person reads; a native tool's are the names and labels it gives its controls.
 */
export function fixedTextProblems(tool: string): string[] {
	const src = join(tool, "src");
	const native = existsSync(join(tool, "Cargo.toml"));
	const interfaceFiles = native
		? [...files(join(src, "app"), ".rs"), ...files(join(src, "features"), ".rs")]
		: files(src, ".tsx");
	return interfaceFiles.flatMap((path) =>
		(native ? fixedInRust(path) : fixedInTsx(path)).map(
			(found) => `${relative(tool, path)}:${found.line}: ${found.text}`,
		),
	);
}

/** `problems` as a test's failure: how many, what each is, and what puts them right. */
export function report(problems: string[], remedy: string): string {
	if (problems.length === 0) return "";
	const shown = problems.slice(0, 60).join("\n");
	const more = problems.length > 60 ? `\n... and ${problems.length - 60} more` : "";
	const count = problems.length === 1 ? "1 problem" : `${problems.length} problems`;
	return `${count}. ${remedy}\n${shown}${more}`;
}

/** How a tool of each kind takes its text from its catalogs. */
const WIRING = {
	browser: {
		file: "src/text.ts",
		uses: /\bcreateText\s*\(/,
		how: "src/text.ts makes the tool's t with createText from @openware/tool-sdk/text",
	},
	native: {
		file: "src/main.rs",
		uses: /\btext::install\s*\(|\binstall\s*\([^)]*catalogs!/,
		how: "src/main.rs calls openware_native::text::install with openware_native::catalogs!()",
	},
};

/**
 * Expects the tool in the folder `tool` to be in every language of Openware: its catalogs
 * complete, its interface's text taken from them, and each catalog a translation. A failure
 * lists everything that is left, so the work can be seen whole.
 */
export function expectEveryLanguage(tool: string): void {
	const wiring = existsSync(join(tool, "Cargo.toml")) ? WIRING.native : WIRING.browser;
	const wired = existsSync(join(tool, wiring.file))
		? readFileSync(join(tool, wiring.file), "utf8")
		: "";
	const left = [
		wiring.uses.test(wired) ? "" : `Not yet: ${wiring.how}.`,
		report(
			catalogProblems(tool),
			"Each of Openware's languages (packages/tool-sdk/src/languages.json) has a catalog with every key of en.json:",
		),
		report(
			fixedTextProblems(tool),
			'Text the interface shows is written into its source. Give each a key in locales/en.json and show it with t("key"):',
		),
		report(translationProblems(tool), "Each catalog is in its own language:"),
	].filter((part) => part !== "");
	const whole = left.join("\n\n");
	expect(whole, `The tool is not in every language yet (docs/languages.md).\n\n${whole}`).toBe("");
}
