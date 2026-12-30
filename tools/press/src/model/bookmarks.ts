import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { changeWithin } from "./change-paragraphs.ts";
import { withMarks } from "./edit-marks.ts";
import { findNamed } from "./find-named.ts";
import { markedRanges } from "./mark-ranges.ts";
import { isBlank, type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { sameWhere } from "./places.ts";
import { randomId } from "./random-id.ts";
import { compareSpots } from "./selection.ts";
import type { Story } from "./stories.ts";
import { childElements, element, type XmlElement } from "./xml.ts";

/** A name for a place or a stretch of text. Those whose names start with _ are hidden. */
export interface Bookmark {
	readonly name: string;
	readonly start: PressPlace;
	readonly end: PressPlace;
	/** The part of the package that its marks are in, and the id that they share there. */
	readonly part: string;
	readonly id: string;
}

const START = "w:bookmarkStart";
const END = "w:bookmarkEnd";

function markId({ attributes }: XmlElement): string {
	return attributes["w:id"] ?? "";
}

const bookmarks = new WeakMap<OpenDocument, readonly Bookmark[]>();

/** The bookmarks of one of a document's texts. */
function marksOf(story: Story): Bookmark[] {
	return markedRanges(story, { start: START, end: END }).map(({ mark, start, end }) => ({
		...{ name: mark.attributes["w:name"] ?? "", start, end },
		...{ part: story.part, id: markId(mark) },
	}));
}

/** The bookmarks of a document in the order of its texts. */
export function bookmarksIn(document: OpenDocument): readonly Bookmark[] {
	const known = bookmarks.get(document);
	if (known !== undefined) return known;
	const read = document.stories.flatMap(marksOf);
	bookmarks.set(document, read);
	return read;
}

/** The bookmark with a name, whose letters may be capitals or not as in Word. */
export function bookmarkNamed(document: OpenDocument, name: string): Bookmark | undefined {
	return findNamed(bookmarksIn(document), name);
}

/** The bookmark with a name. Throws a problem where there is none. */
export function knownBookmark(document: OpenDocument, name: string): Bookmark {
	const bookmark = bookmarkNamed(document, name);
	if (bookmark === undefined) throw new Error(t("problem.no-bookmark", { name }));
	return bookmark;
}

/** Whether a bookmark's name keeps it out of lists, as those that links and tables of contents make do. */
export function isHidden({ name }: Bookmark): boolean {
	return name.startsWith("_");
}

/** The text that a bookmark marks, or the place it starts at where it ends in another text, such as another cell. */
export function bookmarkRange({ start, end }: Bookmark): PressRange {
	const last = sameWhere(start.in, end.in) ? end : start;
	return {
		...{ in: start.in, paragraph: start.paragraph, start: start.offset },
		...{ to: last.paragraph, end: last.offset },
	};
}

/** The elements that start and end the bookmarks inside an element. */
function marksWithin(parent: XmlElement): XmlElement[] {
	return childElements(parent).flatMap((each) =>
		each.name === START || each.name === END ? [each] : marksWithin(each),
	);
}

/** The ids that the bookmarks of a document have. */
function takenIds({ pack, stories }: OpenDocument): ReadonlySet<string> {
	const filled = stories.filter((story) => !isBlank(story));
	const parts = new Set(filled.map(({ part }) => part));
	return new Set([...parts].flatMap((part) => marksWithin(readPart(pack, part)).map(markId)));
}

/** `count` ids that no bookmark of the document has yet. */
export function freeIds(document: OpenDocument, count: number): number[] {
	const taken = takenIds(document);
	const ids = new Set<number>();
	while (ids.size < count) ids.add(randomId((id) => ids.has(id) || taken.has(String(id))));
	return [...ids];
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

/** A package without some of its bookmarks, whose text stays. */
export function withoutBookmarks(pack: OfficePackage, gone: readonly Bookmark[]): OfficePackage {
	const byPart = Map.groupBy(gone, ({ part }) => part);
	return [...byPart].reduce((changed, [part, inPart]) => {
		const root = readPart(changed, part);
		const ids = new Set(inPart.map(({ id }) => id));
		const marks = marksWithin(root).filter((mark) => ids.has(markId(mark)));
		const removed = new Map(marks.map((mark) => [mark, () => []]));
		return withPart(changed, part, changeWithin(root, removed));
	}, pack);
}

/** Whether a bookmark marks a place and no text. */
function isPlace({ start, end }: Bookmark): boolean {
	return sameWhere(start.in, end.in) && compareSpots(start, end) === 0;
}

/** The package that a change made of a document, without the bookmarks whose text it deleted. */
export function withoutEmptied(before: OpenDocument, changed: OfficePackage): OfficePackage {
	const keyOf = ({ part, id, name }: Bookmark) => JSON.stringify([part, id, name]);
	const onText = bookmarksIn(before).filter((bookmark) => !isPlace(bookmark));
	if (onText.length === 0) return changed;
	const keys = new Set(onText.map(keyOf));
	const emptied = bookmarksIn(openDocument(changed)).filter(
		(bookmark) => isPlace(bookmark) && keys.has(keyOf(bookmark)),
	);
	return emptied.length === 0 ? changed : withoutBookmarks(changed, emptied);
}
