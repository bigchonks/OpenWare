import { posix } from "node:path";
import { lineOf } from "../check/rust-source.ts";
import { code, type Finding, finding } from "../check/types.ts";
import { dirOf } from "../names.ts";

/** HTML's own whitespace. A browser reads any other space character as part of a name or value. */
const SPACE = String.raw`[\t\n\f\r ]`;
const NAME = String.raw`[^\t\n\f\r "'>/=]+`;
const UNQUOTED = String.raw`[^\t\n\f\r "'=<>\`]+`;
const TAG = new RegExp(
	`<([a-zA-Z][a-zA-Z0-9]*)((?:${SPACE}+${NAME}(?:${SPACE}*=${SPACE}*(?:"[^"]*"|'[^']*'|${UNQUOTED}))?)*)${SPACE}*/?>`,
	"dy",
);
const ATTRIBUTE = new RegExp(
	`(${NAME})(?:${SPACE}*=${SPACE}*(?:"([^"]*)"|'([^']*)'|(${UNQUOTED})))?`,
	"dg",
);
const CLOSING_TAG = new RegExp(`</([a-zA-Z][a-zA-Z0-9]*)${SPACE}*>`, "y");
const DOCTYPE = new RegExp(`<!doctype${SPACE}+html${SPACE}*>`, "iy");
/** Elements whose content a browser reads as text up to their closing tag. */
const RAW_TEXT = new Set(["script", "style", "title"]);
/** What changes how a browser reads the text of a script: comment marks and script tags. */
const SCRIPT_MARK = /<!--|-->|<\/?script(?=[\t\n\f\r />])/gi;
const BLANK = /^[\t\n\f\r ]*$/;
const ELEMENTS = new Set([
	"html",
	"head",
	"meta",
	"title",
	"link",
	"style",
	"body",
	"div",
	"script",
	"a",
]);
const URL_ATTRIBUTES = new Set(["src", "href", "srcset", "poster", "action", "formaction", "data"]);
const OTHER_ORIGIN = /^(?:[a-z][a-z0-9+.-]*:|\/\/|\\\\)/i;
const ENTRY_FIX =
	'Load the tool\'s code with `<script type="module" src="/src/main.tsx"></script>`.';

export interface HtmlAttribute {
	/** Lower case. */
	name: string;
	/** As written, character references included. */
	raw: string;
	/** Offset of the value in the scanned text. */
	offset: number;
}

export interface HtmlTag {
	/** Lower case. */
	name: string;
	offset: number;
	closing: boolean;
	attributes: HtmlAttribute[];
	/** The content of a `<script>`, `<style>` or `<title>` element, on its opening tag. */
	text?: string;
}

export interface HtmlScan {
	tags: HtmlTag[];
	/** The content of each `<script>`, `<style>` and `<title>` element. */
	rawText: { tag: string; text: string; offset: number }[];
	/** Offsets of each `<` that starts nothing this scan and a browser are sure to read alike. */
	malformed: number[];
}

function matchAt(pattern: RegExp, text: string, start: number): RegExpExecArray | null {
	pattern.lastIndex = start;
	return pattern.exec(text);
}

/** Where the comment that starts at `start` ends for a browser: at `-->`, `--!>`, or at once in `<!-->`. */
function commentEnd(text: string, start: number): number {
	const body = start + 4;
	if (text.startsWith(">", body)) return body + 1;
	if (text.startsWith("->", body)) return body + 2;
	const close = /--!?>/g;
	close.lastIndex = body;
	return close.exec(text) === null ? text.length : close.lastIndex;
}

function attributesOf(source: string, base: number): HtmlAttribute[] {
	return [...source.matchAll(ATTRIBUTE)].map((match) => {
		const group = [2, 3, 4].find((index) => match[index] !== undefined);
		return {
			name: (match[1] ?? "").toLowerCase(),
			raw: group === undefined ? "" : (match[group] ?? ""),
			offset: base + (group === undefined ? match.index : (match.indices?.[group]?.[0] ?? 0)),
		};
	});
}

type ScriptState = "text" | "comment" | "nested";

/** The state after a mark, or nothing when the mark is the closing tag of the script. */
function afterMark(state: ScriptState, mark: string): ScriptState | undefined {
	if (mark === "-->") return "text";
	if (mark === "<!--") return state === "text" ? "comment" : state;
	if (mark === "<script") return state === "comment" ? "nested" : state;
	return state === "nested" ? "comment" : undefined;
}

/**
 * Where a browser ends the script text that starts at `start`. After `<!--`, a `<script` makes the
 * next `</script` part of the text, and `-->` ends both.
 */
function scriptEnd(text: string, start: number): number {
	let state: ScriptState = "text";
	SCRIPT_MARK.lastIndex = start;
	for (let mark = SCRIPT_MARK.exec(text); mark !== null; mark = SCRIPT_MARK.exec(text)) {
		const next = afterMark(state, mark[0].toLowerCase());
		if (next === undefined) return mark.index;
		state = next;
		// The dashes that open a comment also count towards the `-->` that closes it.
		if (mark[0] === "<!--") SCRIPT_MARK.lastIndex = mark.index + 2;
	}
	return text.length;
}

function rawTextEnd(text: string, name: string, start: number): number {
	if (name === "script") return scriptEnd(text, start);
	const close = new RegExp(`</${name}(?=[\\t\\n\\f\\r />])`, "ig");
	close.lastIndex = start;
	return close.exec(text)?.index ?? text.length;
}

/** Reads the raw text after an opening tag and returns the offset of its closing tag. */
function readRawText(text: string, tag: HtmlTag, start: number, scan: HtmlScan): number {
	const end = rawTextEnd(text, tag.name, start);
	tag.text = text.slice(start, end);
	scan.rawText.push({ tag: tag.name, text: tag.text, offset: start });
	return end;
}

/** Reads the markup that starts with the `<` at `start` and returns the offset after it. */
function readMarkup(text: string, start: number, scan: HtmlScan): number {
	if (text.startsWith("<!--", start)) return commentEnd(text, start);
	const doctype = matchAt(DOCTYPE, text, start);
	if (doctype !== null) return start + doctype[0].length;
	const closing = matchAt(CLOSING_TAG, text, start);
	if (closing !== null) {
		const name = (closing[1] ?? "").toLowerCase();
		scan.tags.push({ name, offset: start, closing: true, attributes: [] });
		return start + closing[0].length;
	}
	const tag = matchAt(TAG, text, start);
	if (tag === null) {
		scan.malformed.push(start);
		return start + 1;
	}
	const name = (tag[1] ?? "").toLowerCase();
	const attributes = attributesOf(tag[2] ?? "", tag.indices?.[2]?.[0] ?? start);
	const opening: HtmlTag = { name, offset: start, closing: false, attributes };
	scan.tags.push(opening);
	const end = start + tag[0].length;
	return RAW_TEXT.has(name) ? readRawText(text, opening, end, scan) : end;
}

/**
 * The tags of an HTML page, read as a browser reads them: comments end where a browser ends them,
 * the content of `<script>`, `<style>` and `<title>` is text, not markup, and a script ends where
 * a browser ends it.
 */
export function scanHtml(text: string): HtmlScan {
	const scan: HtmlScan = { tags: [], rawText: [], malformed: [] };
	let index = text.indexOf("<");
	while (index !== -1) index = text.indexOf("<", readMarkup(text, index, scan));
	return scan;
}

const NAMED_ENTITIES: Record<string, string> = {
	colon: ":",
	tab: "\t",
	newline: "\n",
	num: "#",
	excl: "!",
	lpar: "(",
	rpar: ")",
	comma: ",",
	percnt: "%",
	semi: ";",
	quot: '"',
	apos: "'",
	amp: "&",
};

function decodeEntity(entity: string, body: string): string {
	const lower = body.toLowerCase();
	const hex = lower.startsWith("#x");
	const number = lower.startsWith("#")
		? Number.parseInt(lower.slice(hex ? 2 : 1), hex ? 16 : 10)
		: Number.NaN;
	if (Number.isNaN(number)) return NAMED_ENTITIES[lower] ?? entity;
	return number <= 0x10ffff ? String.fromCodePoint(number) : entity;
}

export function decodeEntities(value: string): string {
	return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, decodeEntity);
}

interface Attribute {
	name: string;
	value: string;
}

type Problem = [rule: string, message: string];

/** Whether a path, relative to the repository root, is a file of the page's tool that it may ship. */
export type OwnFile = (path: string) => boolean;

function isJavascriptUrl(value: string): boolean {
	const visible = [...value].filter((char) => char.charCodeAt(0) > 0x20).join("");
	return /^javascript:/i.test(visible);
}

function pointsElsewhere(attribute: Attribute): boolean {
	if (!URL_ATTRIBUTES.has(attribute.name)) return false;
	return attribute.value.split(",").some((part) => OTHER_ORIGIN.test(part.trim()));
}

function attributeProblem(attribute: Attribute): Problem | undefined {
	if (attribute.name.startsWith("on")) {
		return [
			"security:event-attribute",
			`The ${code(attribute.name)} attribute runs inline code. Attach the handler in a Solid component, like \`<button onClick={save}>\`.`,
		];
	}
	if (attribute.name === "srcdoc") {
		return [
			"security:html-injection",
			"The `srcdoc` attribute holds a whole page of HTML. Render the interface with Solid components in src/.",
		];
	}
	if (isJavascriptUrl(attribute.value)) {
		return [
			"security:javascript-url",
			"`javascript:` URLs run inline code. Use a button with an `onClick` handler in a Solid component.",
		];
	}
	if (pointsElsewhere(attribute)) {
		return [
			"security:external-source",
			`${code(`${attribute.name}="${attribute.value}"`)} points to another origin, and tools have no network access. Put the file in the tool and reference it with a path like \`/src/main.tsx\`.`,
		];
	}
	return undefined;
}

/** The file a `src` or `href` of the page names, relative to the repository root. */
function localTarget(page: string, value: string): string {
	return posix.normalize(posix.join(dirOf(page), value.trim()));
}

/** A `<script src>` other than the tool's entry, or a `<link href>` to a file the tool may not ship. */
function sourceProblem(
	page: string,
	tag: string,
	attribute: Attribute,
	isOwnFile: OwnFile,
): Problem | undefined {
	const target = localTarget(page, attribute.value);
	if (tag === "script" && attribute.name === "src") {
		if (target === `${dirOf(page)}/src/main.tsx`) return undefined;
		return [
			"security:external-source",
			`${code(`${attribute.name}="${attribute.value}"`)} is not the tool's entry, the only script the page may load. ${ENTRY_FIX}`,
		];
	}
	if (tag !== "link" || attribute.name !== "href" || isOwnFile(target)) return undefined;
	return [
		"security:external-source",
		`${code(`${attribute.name}="${attribute.value}"`)} is not a file of this tool. ${ENTRY_FIX}`,
	];
}

function isRefresh(tag: string, attributes: Attribute[]): boolean {
	return (
		tag === "meta" &&
		attributes.some(
			(attribute) =>
				attribute.name === "http-equiv" && attribute.value.trim().toLowerCase() === "refresh",
		)
	);
}

/** A script that holds code, or any text at all: a browser may end that text elsewhere than this check. */
function scriptProblem(tag: HtmlTag, attributes: Attribute[]): Problem | undefined {
	if (tag.name !== "script" || tag.closing) return undefined;
	if (!attributes.some((attribute) => attribute.name === "src")) {
		return [
			"security:inline-script",
			'Inline `<script>` code is not allowed. Put the code in src/ and load it with `<script type="module" src="/src/main.tsx"></script>`.',
		];
	}
	if (BLANK.test(tag.text ?? "")) return undefined;
	return [
		"security:inline-script",
		`A \`<script>\` holds nothing between its tags, not even a comment. ${ENTRY_FIX}`,
	];
}

function tagProblems(page: string, tag: HtmlTag, isOwnFile: OwnFile): Problem[] {
	if (!ELEMENTS.has(tag.name)) {
		return [
			[
				"security:html-element",
				`${code(`<${tag.name}>`)} is not allowed in index.html. The page holds only ${[...ELEMENTS].map((name) => code(`<${name}>`)).join(", ")}; render the interface with Solid components in src/.`,
			],
		];
	}
	const attributes = tag.attributes.map(({ name, raw }) => ({ name, value: decodeEntities(raw) }));
	const problems = attributes.flatMap((attribute) => {
		const problem =
			attributeProblem(attribute) ?? sourceProblem(page, tag.name, attribute, isOwnFile);
		return problem === undefined ? [] : [problem];
	});
	if (isRefresh(tag.name, attributes)) {
		problems.push([
			"security:meta-refresh",
			'`<meta http-equiv="refresh">` sends the page somewhere else. Remove it; the shell decides which page a tool shows.',
		]);
	}
	const script = scriptProblem(tag, attributes);
	return script === undefined ? problems : [...problems, script];
}

/**
 * Inline scripts, sources outside the tool, event attributes, `javascript:` URLs, elements the
 * page has no use for and markup a browser may read differently, in a tool's index.html.
 */
export function htmlFindings(path: string, text: string, isOwnFile: OwnFile): Finding[] {
	const scan = scanHtml(text);
	const malformed = scan.malformed.map((offset) =>
		finding(
			"security:malformed-html",
			path,
			'This `<` does not start a tag written as `<name attribute="value">`, a closing tag or a comment, so browsers may read the page differently from this check. Write the tag in that form, and write a literal `<` in text as `&lt;`.',
			lineOf(text, offset),
		),
	);
	const tags = scan.tags.flatMap((tag) =>
		tagProblems(path, tag, isOwnFile).map(([rule, message]) =>
			finding(rule, path, message, lineOf(text, tag.offset)),
		),
	);
	return [...malformed, ...tags];
}
