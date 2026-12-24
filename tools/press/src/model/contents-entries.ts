import { bookmarksIn, freeMarkName, type NewBookmark, withBookmarks } from "./bookmarks.ts";
import { textRuns } from "./edit-inline.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { fieldEnd, fieldStart } from "./field-runs.ts";
import { headingText } from "./headings.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { lengthOf, paragraphAt } from "./places.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import { element, type XmlElement } from "./xml.ts";

/** The levels of headings that a table of contents lists when its field does not tell. */
const ALL_LEVELS = { first: 1, last: 9 };

/** The start of the hidden names of the bookmarks that entries lead to. */
const MARK_PREFIX = "_Toc";

/** What an entry reads until the pages of the document are laid out with it. */
const UNKNOWN_PAGE = "1";

/** What the switches of a TOC field say of the paragraphs it lists. */
interface Switches {
	readonly first: number;
	readonly last: number;
	/** Whether it lists the built-in heading styles. */
	readonly headings: boolean;
	/** Whether it lists paragraphs by their outline level, whatever their style. */
	readonly outline: boolean;
	/** The levels of the other styles it lists, by their names. */
	readonly styles: ReadonlyMap<string, number>;
	readonly linked: boolean;
}

/** The styles that \t names, each before its level. */
function namedStyles(code: string): Map<string, number> {
	const [, list = ""] = /\\t\s+"([^"]*)"/i.exec(code) ?? [];
	const pairs = list.matchAll(/([^,;]+)[,;]\s*(\d)/g);
	return new Map([...pairs].map(([, name = "", level]) => [name.trim(), Number(level)]));
}

function readSwitches(code: string): Switches {
	const [, first, last] = /\\o\s+"(\d)-(\d)"/i.exec(code) ?? [];
	const levels = first === undefined ? ALL_LEVELS : { first: Number(first), last: Number(last) };
	return {
		...levels,
		headings: /\\o\b/i.test(code),
		outline: /\\u\b/i.test(code),
		styles: namedStyles(code),
		linked: /\\h\b/i.test(code),
	};
}

/** An entry of a table of contents, and the heading it is for. */
interface Entry {
	readonly level: number;
	readonly text: string;
	readonly heading: ParagraphBlock;
}

/** The level that a field lists a paragraph at, or undefined where it leaves it out. */
function entryLevel(
	{ looks }: OpenDocument,
	paragraph: ParagraphBlock,
	{ first, last, headings, outline, styles }: Switches,
): number | undefined {
	const { style, look } = looks.paragraph(paragraph);
	const own = styles.get(style);
	if (own !== undefined) return own;
	const [, heading] = /^Heading (\d)$/.exec(style) ?? [];
	const level = headings && heading !== undefined ? Number(heading) : outline && look.outline;
	return level && first <= level && level <= last ? level : undefined;
}

function entriesOf(document: OpenDocument, switches: Switches): Entry[] {
	return paragraphsWithin(document.body).flatMap((heading) => {
		const level = entryLevel(document, heading, switches);
		const text = level === undefined ? "" : headingText(heading);
		return level === undefined || text === "" ? [] : [{ level, text, heading }];
	});
}

/** The names of the bookmarks that entries have led to before, by the paragraphs they are on. */
function knownMarks(document: OpenDocument): Map<XmlElement, string> {
	const own = bookmarksIn(document).filter(({ name }) => name.startsWith(MARK_PREFIX));
	return new Map(own.map(({ name, start }) => [paragraphAt(document, start).element, name]));
}

/** The document with a bookmark on the heading of each entry, and the names of those in order. */
function markEntries(document: OpenDocument, entries: readonly Entry[]) {
	const known = knownMarks(document);
	const taken = new Set(bookmarksIn(document).map(({ name }) => name));
	const added: NewBookmark[] = [];
	const names = entries.map(({ heading }) => {
		const own = known.get(heading.element);
		if (own !== undefined) return own;
		const name = freeMarkName(MARK_PREFIX, (each) => taken.has(each));
		taken.add(name);
		const { number, story } = heading;
		const range = { in: story.where, paragraph: number, start: 0, to: number };
		added.push({ name, range: { ...range, end: lengthOf(heading) } });
		return name;
	});
	const marked = added.length === 0 ? document : openDocument(withBookmarks(document, added));
	return { document: marked, names };
}

/** The document with some built-in styles, and their ids. */
export function withStyles(document: OpenDocument, names: Iterable<string>) {
	const ids = new Map<string, string>();
	let { pack } = document;
	for (const name of new Set(names)) {
		const ensured = ensureBuiltInStyle({ ...document, pack }, name);
		({ pack } = ensured);
		ids.set(name, ensured.id);
	}
	return { document: { ...document, pack }, ids };
}

/** The name of the style of the entries of a level. */
export function entryStyle(level: number): string {
	return `TOC ${level}`;
}

/** The paragraph of an entry `width` points wide, whose page number stands at its right edge after a row of dots. */
export function entryParagraph(
	style: string | undefined,
	width: number,
	content: readonly XmlElement[],
): XmlElement {
	// Rounded down, as a tab stop past the edge would put the number on a line of its own.
	const position = Math.floor(width * 20);
	const stop = element("w:tab", { "w:val": "right", "w:leader": "dot", "w:pos": position });
	const properties = [element("w:pStyle", { "w:val": style }), element("w:tabs", {}, [stop])];
	return element("w:p", {}, [element("w:pPr", {}, properties), ...content]);
}

/** What stands in an entry: its text, a tab and a field for the page of the bookmark on its heading. */
function entryContent(text: string, mark: string, linked: boolean): XmlElement[] {
	const content = [
		...textRuns(`${text}\t`, undefined),
		...fieldStart(`PAGEREF ${mark} \\h`),
		...textRuns(UNKNOWN_PAGE, undefined),
		fieldEnd(),
	];
	if (!linked) return content;
	return [element("w:hyperlink", { "w:anchor": mark, "w:history": 1 }, content)];
}

/** The paragraph that tells that there are no entries. */
function emptyParagraph(code: string, message: string): XmlElement {
	const bold = element("w:rPr", {}, [element("w:b"), element("w:bCs")]);
	return element("w:p", {}, [...fieldStart(code), ...textRuns(message, bold), fieldEnd()]);
}

/** What a TOC field is written with. */
interface ContentsSource {
	readonly code: string;
	/** The width of the column it is in, in points. */
	readonly width: number;
	/** What it reads while the document has no headings. */
	readonly emptyText: string;
}

/**
 * The paragraphs of a TOC field that lists the headings of a document, and the document with the
 * bookmarks and styles that they use, each of its paragraphs keeping its number.
 */
export function contentsParagraphs(
	before: OpenDocument,
	{ code, width, emptyText }: ContentsSource,
): { readonly document: OpenDocument; readonly paragraphs: readonly XmlElement[] } {
	const switches = readSwitches(code);
	const entries = entriesOf(before, switches);
	if (entries.length === 0) {
		return { document: before, paragraphs: [emptyParagraph(code, emptyText)] };
	}
	const { document: marked, names } = markEntries(before, entries);
	const { document, ids } = withStyles(
		marked,
		entries.map(({ level }) => entryStyle(level)),
	);
	const paragraphs = entries.map(({ level, text }, at) => {
		const content = entryContent(text, names[at] ?? "", switches.linked);
		return entryParagraph(ids.get(entryStyle(level)), width, [
			...(at === 0 ? fieldStart(code) : []),
			...content,
			...(at === entries.length - 1 ? [fieldEnd()] : []),
		]);
	});
	return { document, paragraphs };
}
