import {
	enclosing,
	holdsWholeFields,
	isKept,
	isProperties,
	joinRuns,
	remains,
	replaceStretch,
	runContent,
	type Stretch,
	splitSpans,
	withInside,
} from "./edit-inline.ts";
import { isDeletion, readElements, type Span, takesText } from "./inline.ts";
import { currentStamp, type Stamp } from "./tracking.ts";
import { childElements, element, withChildren, type XmlElement } from "./xml.ts";

// What stands in a paragraph while its changes are tracked.

/** What tracks a change: text put into it is inserted or deleted. */
export type ChangeName = "w:ins" | "w:del";

/** What deleted text and the codes of deleted fields are written as. */
const DELETED_PARTS: Readonly<Record<string, string>> = {
	"w:t": "w:delText",
	"w:instrText": "w:delInstrText",
};

/** The element of a change. Its id, which has to be its own in the file, is given to it as the document is saved. */
export function changeElement(
	name: ChangeName,
	{ author, date }: Stamp,
	content: readonly XmlElement[] = [],
): XmlElement {
	return element(name, { "w:id": 0, "w:author": author, "w:date": date }, content);
}

/** Elements new in a paragraph, as an insertion while changes are tracked. */
export function asInserted(added: readonly XmlElement[]): readonly XmlElement[] {
	const stamp = currentStamp();
	return stamp === undefined || added.length === 0 ? added : [changeElement("w:ins", stamp, added)];
}

/** Whether an element is an insertion by the one who makes a change now, whom deleting it needs no record of. */
export function isOwnInsertion({ name, attributes }: XmlElement, { author }: Stamp): boolean {
	return name === "w:ins" && attributes["w:author"] === author;
}

/** Whether two neighbours are changes of one kind by the one who makes a change now. */
function areOneChange(one: XmlElement, other: XmlElement, { author }: Stamp): boolean {
	const isOwn = (each: XmlElement) => each.attributes["w:author"] === author;
	return (
		["w:ins", "w:del"].includes(one.name) && one.name === other.name && isOwn(one) && isOwn(other)
	);
}

/** Elements with the author's changes that stand next to each other as one, and like runs too. */
export function joinChanges(elements: readonly XmlElement[], stamp: Stamp): XmlElement[] {
	const joined: XmlElement[] = [];
	for (const each of elements) {
		const last = joined.at(-1);
		if (last !== undefined && areOneChange(last, each, stamp)) {
			const content = joinRuns([...childElements(last), ...childElements(each)]);
			joined[joined.length - 1] = withChildren(last, content);
		} else joined.push(each);
	}
	return joinRuns(joined);
}

// Inserting

/** What stands in a paragraph with `added` inserted at an offset, in the author's own insertion there or as one of its own. */
export function insertTracked(
	spans: readonly Span[],
	offset: number,
	added: readonly XmlElement[],
	stamp: Stamp,
): XmlElement[] {
	const place = { from: offset, to: offset };
	const holder = enclosing(spans, place);
	if (holder !== undefined && isOwnInsertion(holder.element, stamp)) {
		return replaceStretch(spans, place, added);
	}
	if (holder !== undefined && holder.element.name !== "w:ins") {
		return withInside(spans, holder, (inside) => insertTracked(inside, offset, added, stamp));
	}
	const [before, after] = splitSpans(spans, offset);
	const inserted = added.length === 0 ? [] : [changeElement("w:ins", stamp, added)];
	return joinChanges([...before, ...inserted, ...after], stamp);
}

// Deleting

interface Deletion {
	readonly stamp: Stamp;
	/** Whether some fields go on outside of what is deleted, so that their marks stay. */
	readonly keepFields: boolean;
}

/** A run as deleted text, followed by what deleting leaves of it, such as the anchor of a floating object. */
function deletedRun(run: XmlElement, { stamp, keepFields }: Deletion): XmlElement[] {
	const kept = remains([run], keepFields);
	const staying = new Set(kept.flatMap(childElements));
	const content = runContent(run).filter((part) => !staying.has(part));
	if (content.length === 0) return [run];
	const own = childElements(run).filter((part) => part.name === "w:rPr");
	const parts = content.map((part) => ({ ...part, name: DELETED_PARTS[part.name] ?? part.name }));
	return [changeElement("w:del", stamp, [withChildren(run, [...own, ...parts])]), ...kept];
}

/** What takes the place of an element that is deleted whole. */
function deletedElement(each: XmlElement, deletion: Deletion): XmlElement[] {
	const { stamp, keepFields } = deletion;
	if (isDeletion(each) || isKept(each) || isProperties(each.name)) return [each];
	if (isOwnInsertion(each, stamp)) return remains([each], keepFields);
	if (each.name === "w:r") return deletedRun(each, deletion);
	if (takesText({ element: each })) {
		const inside = childElements(each).flatMap((child) => deletedElement(child, deletion));
		return [withChildren(each, inside)];
	}
	const holdsText = readElements([each]).text !== "";
	return holdsText ? [changeElement("w:del", stamp, [each])] : [each];
}

/** Two rows of elements after one another, the element that was split between them, if one was, whole again. */
function rejoined(
	before: readonly XmlElement[],
	after: readonly XmlElement[],
	wasSplit: boolean,
): XmlElement[] {
	const last = before.at(-1);
	const [first, ...others] = after;
	const isHolder = last !== undefined && takesText({ element: last });
	if (!wasSplit || !isHolder || first?.name !== last.name) return [...before, ...after];
	const more = childElements(first).filter((each) => !isProperties(each.name));
	return [...before.slice(0, -1), withChildren(last, [...childElements(last), ...more]), ...others];
}

/** Whether an element that holds others, such as a link, was left with none. */
function isEmptied(each: XmlElement): boolean {
	return takesText({ element: each }) && childElements(each).length === 0;
}

/** What stands in a paragraph once a stretch of it is deleted: the author's own insertions go, and all else stays as deleted. */
export function deleteTracked(
	spans: readonly Span[],
	{ from, to }: Stretch,
	stamp: Stamp,
): XmlElement[] {
	if (from === to) return spans.map((span) => span.element);
	const [before, rest] = splitSpans(spans, from);
	const [inside, after] = splitSpans(readElements(rest).spans, to - from);
	const deletion = { stamp, keepFields: !holdsWholeFields(inside) };
	const deleted = inside.flatMap((each) => deletedElement(each, deletion));
	const head = rejoined(before, deleted, before.length + rest.length > spans.length);
	const all = rejoined(head, after, inside.length + after.length > rest.length);
	return joinChanges(
		all.filter((each) => !isEmptied(each)),
		stamp,
	);
}
