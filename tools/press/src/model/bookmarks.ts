import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { withMarks } from "./edit-marks.ts";
import { findNamed } from "./find-named.ts";
import { markedRanges } from "./mark-ranges.ts";
import { isBlank, type OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart } from "./package.ts";
import { childElements, element, type XmlElement } from "./xml.ts";

/** A name for a place or a stretch of text. Those whose names start with _ are hidden. */
export interface Bookmark {
	readonly name: string;
	readonly start: PressPlace;
	readonly end: PressPlace;
}

const START = "w:bookmarkStart";
const END = "w:bookmarkEnd";

const bookmarks = new WeakMap<OpenDocument, readonly Bookmark[]>();

/** The bookmarks of a document in the order of its texts. */
export function bookmarksIn(document: OpenDocument): readonly Bookmark[] {
	const known = bookmarks.get(document);
	if (known !== undefined) return known;
	const read = document.stories
		.flatMap((story) => markedRanges(story, { start: START, end: END }))
		.map(({ mark, start, end }) => ({ name: mark.attributes["w:name"] ?? "", start, end }));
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
export function freeIds(document: OpenDocument, count: number): number[] {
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

/** A name for a range of a document's text. */
export interface NewBookmark {
	readonly name: string;
	readonly range: PressRange;
}

/** The document's package with a bookmark on each of some ranges of its text. */
export function withBookmarks(
	document: OpenDocument,
	added: readonly NewBookmark[],
): OfficePackage {
	const ids = freeIds(document, added.length);
	const marks = added.map(({ name, range }, at) => {
		const id = ids[at] ?? 0;
		return {
			start: { in: range.in, paragraph: range.paragraph, offset: range.start },
			end: { in: range.in, paragraph: range.to, offset: range.end },
			starting: [element(START, { "w:id": id, "w:name": name })],
			ending: [element(END, { "w:id": id })],
		};
	});
	return withMarks(document, marks);
}

/** The document's package with a bookmark on a range of its text. */
export function withBookmark(
	document: OpenDocument,
	name: string,
	range: PressRange,
): OfficePackage {
	return withBookmarks(document, [{ name, range }]);
}
