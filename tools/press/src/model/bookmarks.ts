import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import { replaceStretch } from "./edit-inline.ts";
import { findNamed } from "./find-named.ts";
import { contentOf, readElements, readInline, spansWithin } from "./inline.ts";
import { isBlank, type OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart } from "./package.ts";
import { lengthOf, paragraphIn, storyAt } from "./places.ts";
import { type ParagraphBlock, paragraphsWithin, type Story } from "./stories.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** A name for a place or a stretch of text. Those whose names start with _ are hidden. */
export interface Bookmark {
	readonly name: string;
	readonly start: PressPlace;
	readonly end: PressPlace;
}

const START = "w:bookmarkStart";
const END = "w:bookmarkEnd";

/** A bookmark while its text is read. */
interface Reading {
	readonly name: string;
	start?: PressPlace;
	end?: PressPlace;
}

function placeIn({ story, number }: ParagraphBlock, offset: number): PressPlace {
	return { in: story.where, paragraph: number, offset };
}

/** Reads the bookmarks of a text. One that starts between two paragraphs starts at the second of them. */
class BookmarkReader {
	private readonly blocks: ReadonlyMap<XmlElement, ParagraphBlock>;
	private readonly byId = new Map<string, Reading>();
	private readonly read: Reading[] = [];
	private last: PressPlace | undefined;

	constructor(story: Story) {
		this.blocks = new Map(paragraphsWithin(story).map((block) => [block.element, block]));
	}

	readFrom(holder: XmlElement | undefined): Bookmark[] {
		this.walk(holder);
		return this.read.flatMap(({ name, start, end }) =>
			start === undefined ? [] : [{ name, start, end: end ?? start }],
		);
	}

	private walk(parent: XmlElement | undefined): void {
		for (const child of childElements(parent)) {
			const block = this.blocks.get(child);
			if (block !== undefined) this.paragraph(block);
			else if (child.name === START || child.name === END) this.mark(child, undefined);
			else if (child.name !== "mc:Fallback") this.walk(child);
		}
	}

	private paragraph(block: ParagraphBlock): void {
		const start = placeIn(block, 0);
		for (const waiting of this.read) waiting.start ??= start;
		for (const span of spansWithin(readInline(block.element).spans)) {
			this.mark(span.element, placeIn(block, span.start));
		}
		this.last = placeIn(block, lengthOf(block));
	}

	private mark({ name: kind, attributes }: XmlElement, place: PressPlace | undefined): void {
		const id = attributes["w:id"] ?? "";
		if (kind === START) {
			const started: Reading = { name: attributes["w:name"] ?? "" };
			if (place !== undefined) started.start = place;
			this.byId.set(id, started);
			this.read.push(started);
		}
		const ended = kind === END ? this.byId.get(id) : undefined;
		const end = place ?? this.last;
		if (ended?.start !== undefined && end !== undefined) ended.end = end;
	}
}

const bookmarks = new WeakMap<OpenDocument, readonly Bookmark[]>();

/** The bookmarks of a document in the order of its texts. */
export function bookmarksIn(document: OpenDocument): readonly Bookmark[] {
	const known = bookmarks.get(document);
	if (known !== undefined) return known;
	const read = document.stories.flatMap((story) =>
		new BookmarkReader(story).readFrom(story.trail.at(-1)),
	);
	bookmarks.set(document, read);
	return read;
}

/** The bookmark with a name, whose letters may be capitals or not as in Word. */
export function bookmarkNamed(document: OpenDocument, name: string): Bookmark | undefined {
	return findNamed(bookmarksIn(document), name);
}

function markIds(parent: XmlElement): string[] {
	return childElements(parent).flatMap((each) => [
		...(each.name === START ? [each.attributes["w:id"] ?? ""] : []),
		...markIds(each),
	]);
}

/** The ids that the bookmarks of a document have. */
function takenIds({ pack, stories }: OpenDocument): ReadonlySet<string> {
	const filled = stories.filter((story) => !isBlank(story));
	const parts = new Set(filled.map(({ part }) => part));
	return new Set([...parts].flatMap((part) => markIds(readPart(pack, part))));
}

/** The first `count` ids that no bookmark of the document has yet. */
function freeIds(document: OpenDocument, count: number): number[] {
	const taken = takenIds(document);
	const ids: number[] = [];
	for (let id = 0; ids.length < count; id += 1) {
		if (!taken.has(String(id))) ids.push(id);
	}
	return ids;
}

/** A hidden name for a new bookmark that is not taken: `prefix`, such as _Toc, and nine digits. */
export function freeMarkName(prefix: string, isTaken: (name: string) => boolean): string {
	let name: string;
	do {
		name = `${prefix}${100_000_000 + Math.floor(Math.random() * 900_000_000)}`;
	} while (isTaken(name));
	return name;
}

/** A change that puts marks into a paragraph at an offset. */
function withMarks(offset: number, marks: readonly XmlElement[]): ParagraphChange {
	return (paragraph) => {
		const { spans } = readElements(contentOf(paragraph));
		const own = findChild(paragraph, "w:pPr");
		const content = replaceStretch(spans, { from: offset, to: offset }, marks);
		return withChildren(paragraph, [...(own === undefined ? [] : [own]), ...content]);
	};
}

/** A name for a range of a document's text. */
export interface NewBookmark {
	readonly name: string;
	readonly range: PressRange;
}

/** The changes to the paragraphs at the ends of a range that put a bookmark on it. */
function markChanges(document: OpenDocument, { name, range }: NewBookmark, id: number) {
	const { in: where, paragraph, start, to, end } = range;
	const starting = element(START, { "w:id": id, "w:name": name });
	const ending = element(END, { "w:id": id });
	const story = storyAt(document, where);
	const first = paragraphIn(story, paragraph);
	const last = paragraphIn(story, to);
	if (first === last && start === end) {
		return [{ block: first, change: withMarks(start, [starting, ending]) }];
	}
	return [
		{ block: last, change: withMarks(end, [ending]) },
		{ block: first, change: withMarks(start, [starting]) },
	];
}

/** The document's package with a bookmark on each of some ranges of its text. */
export function withBookmarks(
	document: OpenDocument,
	added: readonly NewBookmark[],
): OfficePackage {
	const ids = freeIds(document, added.length);
	const marks = added.flatMap((each, at) => markChanges(document, each, ids[at] ?? 0));
	const changes = [...Map.groupBy(marks, ({ block }) => block)].map(([block, own]) => {
		const change: ParagraphChange = (paragraph) =>
			own.reduce((marked, each) => each.change(marked), paragraph);
		return [block, change] as const;
	});
	return changeParagraphs(document, new Map(changes));
}

/** The document's package with a bookmark on a range of its text. */
export function withBookmark(
	document: OpenDocument,
	name: string,
	range: PressRange,
): OfficePackage {
	return withBookmarks(document, [{ name, range }]);
}
