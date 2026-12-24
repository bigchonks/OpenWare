import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import { replaceStretch } from "./edit-inline.ts";
import { contentOf, readElements, readInline, spansWithin } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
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
	const all = bookmarksIn(document);
	const lower = name.toLowerCase();
	return (
		all.find((each) => each.name === name) ?? all.find((each) => each.name.toLowerCase() === lower)
	);
}

function markIds(parent: XmlElement): string[] {
	return childElements(parent).flatMap((each) => [
		...(each.name === START ? [each.attributes["w:id"] ?? ""] : []),
		...markIds(each),
	]);
}

/** An id that no bookmark of the document has yet. */
function freeId({ pack, stories }: OpenDocument): number {
	const parts = new Set(stories.map(({ part }) => part));
	const taken = new Set([...parts].flatMap((part) => markIds(readPart(pack, part))));
	let id = 0;
	while (taken.has(String(id))) id += 1;
	return id;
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

/** The document's package with a bookmark on a range of its text. */
export function withBookmark(
	document: OpenDocument,
	name: string,
	{ in: where, paragraph, start, to, end }: PressRange,
): OfficePackage {
	const id = freeId(document);
	const starting = element(START, { "w:id": id, "w:name": name });
	const ending = element(END, { "w:id": id });
	const story = storyAt(document, where);
	const first = paragraphIn(story, paragraph);
	const last = paragraphIn(story, to);
	if (first !== last) {
		const changes = [
			[first, withMarks(start, [starting])],
			[last, withMarks(end, [ending])],
		] as const;
		return changeParagraphs(document, new Map(changes));
	}
	const mark: ParagraphChange = (before) =>
		start === end
			? withMarks(start, [starting, ending])(before)
			: withMarks(start, [starting])(withMarks(end, [ending])(before));
	return changeParagraphs(document, new Map([[first, mark]]));
}
