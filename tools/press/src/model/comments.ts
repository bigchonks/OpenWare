import type { Drawing } from "./drawing.ts";
import { readInline, spansWithin } from "./inline.ts";
import { type MarkedRange, markedRanges } from "./mark-ranges.ts";
import { findPart, type OfficePackage, relatedPart } from "./package.ts";
import { type ParagraphBlock, paragraphsWithin, readStory, type Story } from "./stories.ts";
import { booleanAttribute, childrenNamed, numberAttribute, type XmlElement } from "./xml.ts";

/** The elements that mark the text a comment is on. */
export const COMMENT_MARKS = {
	start: "w:commentRangeStart",
	end: "w:commentRangeEnd",
	point: "w:commentReference",
} as const;

/** An object where it is anchored in the text, which a comment can be on. */
interface Anchored {
	readonly drawing: Drawing;
	readonly element: XmlElement;
	readonly paragraph: ParagraphBlock;
	readonly offset: number;
}

/** One remark of a thread: its first comment or a reply. */
export interface Remark {
	/** The w:id that its marks in the text name it by. */
	readonly id: string;
	readonly author: string;
	readonly initials: string;
	/** An ISO 8601 date and time, or empty. */
	readonly date: string;
	readonly text: string;
	readonly element: XmlElement;
	/** The w14:paraIds of its paragraphs, by which commentsExtended.xml names it. */
	readonly paragraphIds: readonly string[];
}

/** A comment and its replies, and the text they are on. */
export interface CommentThread extends Pick<MarkedRange, "start" | "end"> {
	/** Its place among the threads, from 1. */
	readonly number: number;
	readonly first: Remark;
	readonly replies: readonly Remark[];
	readonly resolved: boolean;
	/** The name of the object it is on, or null for text. */
	readonly object: string | null;
	/** The path of the part that its text is in. */
	readonly part: string;
	/** The text of its first comment. */
	readonly story: Story;
}

/** What commentsExtended.xml tells of a remark. */
interface Extension {
	/** The w14:paraId of the remark it replies to. */
	readonly parent: string | undefined;
	readonly done: boolean;
}

/** The first letters of the words of a name, such as AL for Ana Lima. */
export function initialsOf(name: string): string {
	const letters = name.split(/\s+/).map(([letter = ""]) => letter.toUpperCase());
	return letters.join("").slice(0, 9);
}

function readRemark(root: XmlElement, part: string, element: XmlElement): Remark {
	const plain = { where: null, tableStyle: undefined, automatic: undefined };
	const paragraphs = paragraphsWithin(readStory({ ...plain, part, trail: [root, element] }));
	const author = element.attributes["w:author"] ?? "";
	return {
		id: element.attributes["w:id"] ?? "",
		author,
		initials: element.attributes["w:initials"] ?? initialsOf(author),
		date: element.attributes["w:date"] ?? "",
		text: paragraphs.map((each) => readInline(each.element).text).join("\n"),
		element,
		paragraphIds: paragraphs.flatMap((each) => each.element.attributes["w14:paraId"] ?? []),
	};
}

function readExtensions(pack: OfficePackage, main: string): Map<string, Extension> {
	const part = relatedPart(pack, main, "commentsExtended");
	const root = part === undefined ? undefined : findPart(pack, part);
	return new Map(
		childrenNamed(root, "w15:commentEx").map((each) => [
			each.attributes["w15:paraId"] ?? "",
			{
				parent: each.attributes["w15:paraIdParent"],
				done: booleanAttribute(each, "w15:done") ?? false,
			},
		]),
	);
}

/** The remarks of a document's comments part, and which of them answer which. */
interface Remarks {
	readonly part: string;
	readonly root: XmlElement;
	readonly all: readonly Remark[];
	/** The first comment of the thread that a remark is in, itself where it answers none. */
	firstOf(remark: Remark): Remark;
	isDone(remark: Remark): boolean;
}

/** The remarks of the comments of the document at `main`, or undefined where it has no part for them. */
export function readRemarks(pack: OfficePackage, main: string): Remarks | undefined {
	const part = relatedPart(pack, main, "comments");
	const root = part === undefined ? undefined : findPart(pack, part);
	if (part === undefined || root === undefined) return undefined;
	const all = childrenNamed(root, "w:comment").map((each) => readRemark(root, part, each));
	const byParagraph = new Map(
		all.flatMap((remark) => remark.paragraphIds.map((id) => [id, remark] as const)),
	);
	const extensions = readExtensions(pack, main);
	const extensionOf = ({ paragraphIds }: Remark) =>
		paragraphIds.map((id) => extensions.get(id)).find((each) => each !== undefined);
	const firstOf = (remark: Remark) => {
		const passed = new Set<Remark>();
		let first = remark;
		while (!passed.has(first)) {
			passed.add(first);
			first = byParagraph.get(extensionOf(first)?.parent ?? "") ?? first;
		}
		return first;
	};
	return { part, root, all, firstOf, isDone: (remark) => extensionOf(remark)?.done ?? false };
}

/** The elements that stand in the paragraph an object is anchored in. */
function elementsAround({ paragraph }: Anchored): XmlElement[] {
	return spansWithin(readInline(paragraph.element).spans).map(({ element }) => element);
}

/** The object whose run is all that stands between the marks of a range, if that is so. */
function objectOn({ mark, start, end }: MarkedRange, drawings: readonly Anchored[]): string | null {
	if (start.paragraph !== end.paragraph) return null;
	const beside = drawings.filter(({ offset }) => offset === start.offset);
	const elements = beside.map((each) => elementsAround(each)).find((all) => all.includes(mark));
	if (elements === undefined) return null;
	const last = elements.findIndex(
		({ name, attributes }) =>
			name === COMMENT_MARKS.end && attributes["w:id"] === mark.attributes["w:id"],
	);
	const inside = new Set(elements.slice(elements.indexOf(mark), Math.max(0, last)));
	const [object, ...others] = beside.filter(({ element }) => inside.has(element));
	if (object === undefined || others.length > 0) return null;
	const { name, wrapping } = object.drawing;
	const length = wrapping === "in-line" ? 1 : 0;
	return end.offset - start.offset === length ? name : null;
}

/** The ranges of comments in a text, those that start at one place in the order they were posted. */
function rangesIn(story: Story): MarkedRange[] {
	const postedAt = ({ mark }: MarkedRange) => numberAttribute(mark, "w:id", 0);
	const byStart = Map.groupBy(
		markedRanges(story, COMMENT_MARKS),
		({ start }) => `${JSON.stringify(start.in)} ${start.paragraph} ${start.offset}`,
	);
	return [...byStart.values()].flatMap((together) =>
		together.sort((one, other) => postedAt(one) - postedAt(other)),
	);
}

/** Reads the comments of the document at `main` on some of its texts, in the order of those. */
export function readComments(
	{ pack, main }: { readonly pack: OfficePackage; readonly main: string },
	texts: readonly Story[],
	drawings: readonly Anchored[],
): CommentThread[] {
	const remarks = readRemarks(pack, main);
	if (remarks === undefined) return [];
	const { part, root, all, firstOf, isDone } = remarks;
	const inThread = Map.groupBy(all, firstOf);
	const firsts = new Map([...inThread.keys()].map((remark) => [remark.id, remark]));
	const ranges = texts.flatMap((story) =>
		rangesIn(story).map((range) => ({ range, on: story.part })),
	);
	const threads: CommentThread[] = [];
	for (const { range, on } of ranges) {
		const first = firsts.get(range.mark.attributes["w:id"] ?? "");
		if (first === undefined) continue;
		const number = threads.length + 1;
		const plain = { tableStyle: undefined, automatic: undefined };
		const trail = [root, first.element];
		threads.push({
			number,
			first,
			replies: (inThread.get(first) ?? []).filter((each) => each !== first),
			resolved: isDone(first),
			start: range.start,
			end: range.end,
			object: objectOn(range, drawings),
			part: on,
			story: readStory({ where: { comment: number }, part, trail, ...plain }),
		});
	}
	return threads;
}
