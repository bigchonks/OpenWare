import { changeParagraphs, withNodes } from "./change-paragraphs.ts";
import {
	COMMENT_MARKS,
	type CommentThread,
	initialsOf,
	type Remark,
	readRemarks,
} from "./comments.ts";
import { joinRuns, runContent, textRuns } from "./edit-inline.ts";
import { withMarks } from "./edit-marks.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { ensurePart, ensurePartWith } from "./ensure-part.ts";
import { type AnchoredDrawing, isBlank, type OpenDocument } from "./open-document.ts";
import { findPart, type OfficePackage, readPart, relatedPart, withPart } from "./package.ts";
import type { Stamp } from "./tracking.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
	type XmlNode,
} from "./xml.ts";

/** The namespaces that comments need beside those of the text. */
const WORD_2010 = "http://schemas.microsoft.com/office/word/2010/wordml";
const WORD_2012 = "http://schemas.microsoft.com/office/word/2012/wordml";
const COMPATIBILITY = "http://schemas.openxmlformats.org/markup-compatibility/2006";

/** The numbers below which the ids of paragraphs stay. */
const MOST_PARAGRAPH_IDS = 2 ** 31;

/** What someone writes: a comment or a reply. */
export interface NewRemark extends Stamp {
	readonly text: string;
}

/** The text a new comment goes on, or the object. */
export type CommentTarget = Pick<CommentThread, "start" | "end"> | AnchoredDrawing;

// The elements of comments

/** An id for a paragraph, eight hexadecimal digits, that none of `taken` is. */
function freeParagraphId(taken: ReadonlySet<string>): string {
	let id: string;
	do {
		const number = 1 + Math.floor(Math.random() * (MOST_PARAGRAPH_IDS - 1));
		id = number.toString(16).toUpperCase().padStart(8, "0");
	} while (taken.has(id));
	return id;
}

function styledRun(style: string, content: XmlElement): XmlElement {
	const own = element("w:rPr", {}, [element("w:rStyle", { "w:val": style })]);
	return element("w:r", {}, [own, content]);
}

/** The run in the text that a comment is shown at. */
function referenceRun(style: string, id: string): XmlElement {
	return styledRun(style, element(COMMENT_MARKS.point, { "w:id": id }));
}

/** Paragraphs that hold the lines of a comment, its own mark first. The last one has the id that names the comment. */
function linesOf(
	text: string,
	mark: XmlElement,
	{ properties, id }: { properties: XmlElement | undefined; id: string | undefined },
): XmlElement[] {
	const lines = text.split("\n");
	return lines.map((line, at) => {
		const name = at === lines.length - 1 ? id : undefined;
		return element("w:p", { "w14:paraId": name }, [
			...(properties === undefined ? [] : [properties]),
			...(at === 0 ? [mark] : []),
			...textRuns(line, undefined),
		]);
	});
}

// The parts that hold them

/** The comments' root with the namespaces that the text has, which a link in a comment needs, and that of the ids of paragraphs. */
function withNamespaces(root: XmlElement, main: XmlElement): XmlElement {
	const attributes: Record<string, string> = {
		...main.attributes,
		"xmlns:mc": COMPATIBILITY,
		"xmlns:w14": WORD_2010,
		...root.attributes,
	};
	const ignorable = (attributes["mc:Ignorable"] ?? "").split(" ").filter((each) => each !== "");
	attributes["mc:Ignorable"] = [...new Set([...ignorable, "w14"])].join(" ");
	return { ...root, attributes };
}

function ensureComments(pack: OfficePackage, main: string) {
	const { pack: holder, path } = ensurePart(pack, main, "comments");
	const root = withNamespaces(readPart(holder, path), readPart(holder, main));
	return { pack: withPart(holder, path, root), path, root };
}

function paragraphIdsIn(root: XmlElement): Set<string> {
	const inside = childElements(root).flatMap((each) => [...paragraphIdsIn(each)]);
	const own = root.attributes["w14:paraId"];
	return new Set(own === undefined ? inside : [own, ...inside]);
}

/** The package with what commentsExtended.xml tells of comments changed. */
function changeExtensions(
	pack: OfficePackage,
	main: string,
	change: (entries: readonly XmlElement[]) => readonly XmlElement[],
): OfficePackage {
	const names = { "xmlns:w15": WORD_2012, "xmlns:mc": COMPATIBILITY, "mc:Ignorable": "w15" };
	const empty = element("w15:commentsEx", names);
	const { pack: holder, path } = ensurePartWith(pack, main, "commentsExtended", empty);
	const root = readPart(holder, path);
	return withPart(holder, path, withChildren(root, change(childElements(root))));
}

/** Tells of a remark that it has no entry for yet. */
function withExtension(
	entries: readonly XmlElement[],
	{ id, parent }: { id: string; parent?: string },
): readonly XmlElement[] {
	if (entries.some((each) => each.attributes["w15:paraId"] === id)) return entries;
	const names = { "w15:paraId": id, "w15:paraIdParent": parent, "w15:done": 0 };
	return [...entries, element("w15:commentEx", names)];
}

/** Writes a remark into the comments' part. Its id is not in the text yet. */
function addRemark(
	document: OpenDocument,
	{ text, author, date }: NewRemark,
	parent?: string,
): { pack: OfficePackage; id: string; reference: XmlElement } {
	const { main } = document;
	const body = ensureBuiltInStyle(document, "Comment Text");
	const mark = ensureBuiltInStyle({ ...document, pack: body.pack }, "Comment Reference");
	const { pack, path, root } = ensureComments(mark.pack, main);
	const taken = childElements(root).map((each) => numberAttribute(each, "w:id", 0));
	const id = String(Math.max(-1, ...taken) + 1);
	const paragraphId = freeParagraphId(paragraphIdsIn(root));
	const properties = element("w:pPr", {}, [element("w:pStyle", { "w:val": body.id })]);
	const names = {
		...{ "w:id": id, "w:author": author, "w:date": date },
		"w:initials": initialsOf(author),
	};
	const own = styledRun(mark.id, element("w:annotationRef"));
	const added = element("w:comment", names, linesOf(text, own, { properties, id: paragraphId }));
	const held = withPart(pack, path, withChildren(root, [...root.children, added]));
	const extension = parent === undefined ? { id: paragraphId } : { id: paragraphId, parent };
	return {
		pack: changeExtensions(held, main, (entries) => withExtension(entries, extension)),
		id,
		reference: referenceRun(mark.id, id),
	};
}

/** The document's package with a remark in place of itself in the comments' part. */
function replaceRemark(
	{ pack, main }: Pick<OpenDocument, "pack" | "main">,
	{ element: before }: Remark,
	after: XmlElement,
): OfficePackage {
	const { pack: holder, path, root } = ensureComments(pack, main);
	const children = childElements(root).map((each) => (each === before ? after : each));
	return withPart(holder, path, withChildren(root, children));
}

/** The id by which commentsExtended.xml names a remark, and the package in which one of its paragraphs has it. */
function namedRemark(document: OpenDocument, remark: Remark): { pack: OfficePackage; id: string } {
	const { pack, main } = document;
	const known = remark.paragraphIds.at(-1);
	if (known !== undefined) return { pack, id: known };
	const id = freeParagraphId(paragraphIdsIn(ensureComments(pack, main).root));
	const paragraphs = childElements(remark.element);
	const last = paragraphs.findLast(({ name }) => name === "w:p") ?? element("w:p");
	const named = { ...last, attributes: { ...last.attributes, "w14:paraId": id } };
	const others = paragraphs.filter((each) => each !== last);
	return {
		pack: replaceRemark(document, remark, withChildren(remark.element, [...others, named])),
		id,
	};
}

// The marks in the text

function isReference({ name }: XmlElement): boolean {
	return name === COMMENT_MARKS.point;
}

/** The ids of the comments that an element marks: one of the ends of a range, or a run with references. */
function markedIds(each: XmlElement): string[] {
	const { start, end } = COMMENT_MARKS;
	const marks = each.name === "w:r" ? childElements(each).filter(isReference) : [each];
	return marks
		.filter(({ name }) => name === start || name === end || name === COMMENT_MARKS.point)
		.map(({ attributes }) => attributes["w:id"] ?? "");
}

/** An element with the marks of comments in it changed, the runs that a mark parted joined again. */
function rewriteMarks(
	parent: XmlElement,
	change: (mark: XmlElement, ids: readonly string[]) => readonly XmlElement[],
): XmlElement {
	const children = parent.children.flatMap<XmlNode>((child) => {
		if (typeof child === "string") return [child];
		const ids = markedIds(child);
		return ids.length > 0 ? change(child, ids) : [rewriteMarks(child, change)];
	});
	const inside = withNodes(parent, children);
	if (inside === parent || parent.name !== "w:p") return inside;
	return withChildren(inside, joinRuns(childElements(inside)));
}

/** A mark without those of some comments. A run that held nothing else goes with them. */
function withoutMarks(
	mark: XmlElement,
	ids: readonly string[],
	gone: ReadonlySet<string>,
): XmlElement[] {
	if (!ids.some((id) => gone.has(id))) return [mark];
	if (mark.name !== "w:r") return [];
	const kept = childElements(mark).filter(
		(each) => !isReference(each) || !gone.has(each.attributes["w:id"] ?? ""),
	);
	const left = withChildren(mark, kept);
	return runContent(left).length === 0 ? [] : [left];
}

function changeMarks(
	pack: OfficePackage,
	part: string,
	change: Parameters<typeof rewriteMarks>[1],
): OfficePackage {
	return withPart(pack, part, rewriteMarks(readPart(pack, part), change));
}

function holds(parent: XmlElement, sought: XmlElement): boolean {
	return parent === sought || childElements(parent).some((each) => holds(each, sought));
}

/** A run parted so that an object of it stands in a run of its own between marks. */
function markedRun(
	run: XmlElement,
	object: XmlElement,
	[before, after]: readonly [readonly XmlElement[], readonly XmlElement[]],
): XmlElement[] {
	const own = childrenNamed(run, "w:rPr");
	const content = runContent(run);
	const at = content.findIndex((each) => holds(each, object));
	const runOf = (parts: readonly XmlElement[]) =>
		parts.length === 0 ? [] : [withChildren(run, [...own, ...parts])];
	return [
		...runOf(content.slice(0, at)),
		...before,
		...runOf(content.slice(at, at + 1)),
		...after,
		...runOf(content.slice(at + 1)),
	];
}

/** An element with marks around the run of an object in it. */
function withObjectMarked(
	parent: XmlElement,
	object: XmlElement,
	marks: readonly [readonly XmlElement[], readonly XmlElement[]],
): XmlElement {
	const children = childElements(parent).flatMap((child) => {
		if (!holds(child, object)) return [child];
		return child.name === "w:r"
			? markedRun(child, object, marks)
			: [withObjectMarked(child, object, marks)];
	});
	return withNodes(parent, children);
}

// Changing comments

/** The document's package with a new comment on a stretch of its text or on an object, and the comment's id. */
export function withComment(
	document: OpenDocument,
	target: CommentTarget,
	remark: NewRemark,
): { pack: OfficePackage; id: string } {
	const { pack, id, reference } = addRemark(document, remark);
	const starting = [element(COMMENT_MARKS.start, { "w:id": id })];
	const ending = [element(COMMENT_MARKS.end, { "w:id": id }), reference];
	const holder = { ...document, pack };
	if (!("drawing" in target)) {
		const { start, end } = target;
		return { pack: withMarks(holder, [{ start, end, starting, ending }]), id };
	}
	const change = (paragraph: XmlElement) =>
		withObjectMarked(paragraph, target.element, [starting, ending]);
	return { pack: changeParagraphs(holder, new Map([[target.paragraph, change]])), id };
}

/** The document's package with a reply in a thread, marked where the thread is. */
export function withReply(
	document: OpenDocument,
	{ first, part }: CommentThread,
	remark: NewRemark,
): OfficePackage {
	const { main } = document;
	const named = namedRemark(document, first);
	const listed = changeExtensions(named.pack, main, (entries) =>
		withExtension(entries, { id: named.id }),
	);
	const { pack, id, reference } = addRemark({ ...document, pack: listed }, remark, named.id);
	return changeMarks(pack, part, (mark, ids) => {
		if (!ids.includes(first.id)) return [mark];
		const added = mark.name === "w:r" ? reference : element(mark.name, { "w:id": id });
		return [mark, added];
	});
}

/** The document's package with another text in a comment or reply. */
export function withRemarkText(
	document: OpenDocument,
	remark: Remark,
	text: string,
): OfficePackage {
	const [paragraph] = childrenNamed(remark.element, "w:p");
	const runs = childrenNamed(paragraph, "w:r");
	const own = runs.find((run) => findChild(run, "w:annotationRef") !== undefined);
	const mark = own ?? element("w:r", {}, [element("w:annotationRef")]);
	const properties = findChild(paragraph, "w:pPr");
	const lines = linesOf(text, mark, { properties, id: remark.paragraphIds.at(-1) });
	return replaceRemark(document, remark, withChildren(remark.element, lines));
}

/** The document's package with a thread resolved or open again. */
export function withResolved(
	document: OpenDocument,
	{ first, replies }: CommentThread,
	isResolved: boolean,
): OfficePackage {
	const { pack, id } = namedRemark(document, first);
	const ids = new Set([id, ...[first, ...replies].flatMap((each) => each.paragraphIds)]);
	return changeExtensions(pack, document.main, (entries) =>
		withExtension(entries, { id }).map((each) =>
			ids.has(each.attributes["w15:paraId"] ?? "")
				? { ...each, attributes: { ...each.attributes, "w15:done": isResolved ? "1" : "0" } }
				: each,
		),
	);
}

/** The package without some remarks in the parts for comments, whose marks stay in the text. */
function withoutRemarks(
	pack: OfficePackage,
	main: string,
	remarks: readonly Remark[],
): OfficePackage {
	const path = relatedPart(pack, main, "comments");
	const root = path === undefined ? undefined : findPart(pack, path);
	if (path === undefined || root === undefined || remarks.length === 0) return pack;
	const ids = new Set(remarks.map(({ id }) => id));
	const names = new Set(remarks.flatMap(({ paragraphIds }) => paragraphIds));
	const kept = childElements(root).filter((each) => !ids.has(each.attributes["w:id"] ?? ""));
	const left = withPart(pack, path, withChildren(root, kept));
	if (relatedPart(left, main, "commentsExtended") === undefined) return left;
	return changeExtensions(left, main, (entries) =>
		entries.filter((each) => !names.has(each.attributes["w15:paraId"] ?? "")),
	);
}

/** The document's package without some comments and replies, whose text stays. */
export function withoutComments(
	{ pack, main, comments }: OpenDocument,
	remarks: readonly Remark[],
): OfficePackage {
	const gone = new Set(remarks.map(({ id }) => id));
	const isGone = ({ id }: Remark) => gone.has(id);
	const touched = comments.filter(({ first, replies }) => [first, ...replies].some(isGone));
	const parts = new Set(touched.map(({ part }) => part));
	return [...parts].reduce(
		(left, part) => changeMarks(left, part, (mark, ids) => withoutMarks(mark, ids, gone)),
		withoutRemarks(pack, main, remarks),
	);
}

/** The ids of the comments that an element marks anywhere in it. */
function idsMarkedIn(parent: XmlElement, found = new Set<string>()): Set<string> {
	for (const child of childElements(parent)) {
		for (const id of markedIds(child)) found.add(id);
		idsMarkedIn(child, found);
	}
	return found;
}

/** The document's package without the threads that nothing in the text marks any more, as it is saved. */
export function withoutLostComments({ pack, main, stories }: OpenDocument): OfficePackage {
	const remarks = readRemarks(pack, main);
	if (remarks === undefined) return pack;
	const parts = new Set(stories.filter((story) => !isBlank(story)).map(({ part }) => part));
	const marked = new Set(
		[main, ...parts].flatMap((part) => [...idsMarkedIn(readPart(pack, part))]),
	);
	const lost = remarks.all.filter((each) => !marked.has(remarks.firstOf(each).id));
	return withoutRemarks(pack, main, lost);
}
