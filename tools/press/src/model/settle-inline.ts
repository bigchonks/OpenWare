import {
	FIELD_PARTS,
	holdsWholeFields,
	isKept,
	joinRuns,
	type Stretch,
	splitSpans,
	withOwnProperties,
} from "./edit-inline.ts";
import { isDeletion, readElements, type Span, spansWithin } from "./inline.ts";
import { withoutProperties } from "./properties.ts";
import { childElements, findChild, withChildren, type XmlElement } from "./xml.ts";

// What stands in a paragraph once tracked changes in it are accepted or rejected.

/** Which tracked changes are settled, and how. */
export interface Settlement {
	/** Whether they are accepted; else they are rejected. */
	readonly accept: boolean;
	/** Tells whether an element that records a change, such as w:ins or w:rPrChange, is one of them. */
	settles(record: XmlElement): boolean;
}

/** The elements that hold text whose insertion or deletion is tracked. */
const HOLDERS = new Set(["w:ins", "w:del", "w:moveFrom", "w:moveTo"]);

/** What the parts of deleted runs are called once they are no longer deleted. */
const RESTORED: Readonly<Record<string, string>> = {
	"w:delText": "w:t",
	"w:delInstrText": "w:instrText",
};

const EVERYTHING: Stretch = { from: 0, to: Number.POSITIVE_INFINITY };

/** Whether settling a change takes away what it is on: a deletion accepted, or an insertion rejected. */
export function takesAway(record: XmlElement, { accept }: Settlement): boolean {
	return isDeletion(record) === accept;
}

/** Whether a stretch holds any of an element's characters, or the place of one without any. */
function isOn({ start, end }: Span, { from, to }: Stretch): boolean {
	return start === end ? from <= start && start <= to : from < to && start < to && from < end;
}

/** A part of a run as it is written outside of a deletion. */
function restoredPart(part: XmlElement): XmlElement {
	const name = RESTORED[part.name];
	return name === undefined ? part : { ...part, name };
}

/** An element of deleted text as text that is not deleted; a deletion inside it stays one. */
function restored(each: XmlElement): XmlElement {
	if (isDeletion(each)) return each;
	const change = each.name === "w:r" ? restoredPart : restored;
	return withChildren(each, childElements(each).map(change));
}

/** The formatting that settling a change leaves of a w:rPr that records one, or undefined for none. */
export function settledFont(font: XmlElement, { accept }: Settlement): XmlElement | undefined {
	const left = accept
		? withoutProperties(font, "w:rPrChange")
		: findChild(font, "w:rPrChange/w:rPr");
	return left === undefined || left.children.length === 0 ? undefined : left;
}

/** Settles the changes in a paragraph. */
class Settler {
	private readonly settlement: Settlement;
	/** Whether some fields go on outside of what goes, so that their marks stay. */
	private readonly keepFields: boolean;

	constructor(settlement: Settlement, keepFields: boolean) {
		this.settlement = settlement;
		this.keepFields = keepFields;
	}

	settled(spans: readonly Span[], stretch: Stretch): XmlElement[] {
		return spans.flatMap((span) =>
			isOn(span, stretch) ? this.span(span, stretch) : [span.element],
		);
	}

	private span(span: Span, stretch: Stretch): XmlElement[] {
		const { element: whole, children } = span;
		const { settles } = this.settlement;
		if (whole.name === "w:r") return this.run(span, stretch);
		if (HOLDERS.has(whole.name) && settles(whole)) {
			return this.parted(span, stretch, (inside) => this.change(inside));
		}
		if (children.length === 0 || whole.name === "mc:AlternateContent") return [whole];
		const inside = this.settled(children, stretch);
		if (inside.every((each, at) => each === children[at]?.element)) return [whole];
		return inside.length === 0 ? [] : [withChildren(whole, inside)];
	}

	private run(span: Span, stretch: Stretch): XmlElement[] {
		const font = findChild(span.element, "w:rPr");
		const record = findChild(font, "w:rPrChange");
		if (font === undefined || record === undefined || !this.settlement.settles(record)) {
			return [span.element];
		}
		const left = settledFont(font, this.settlement);
		return this.parted(span, stretch, (run) => [withOwnProperties(run, left)]);
	}

	/** An element with a change made of the part of it that is in a stretch. */
	private parted(
		span: Span,
		{ from, to }: Stretch,
		change: (inside: XmlElement) => XmlElement[],
	): XmlElement[] {
		const { element: whole, start, end } = span;
		if (from <= start && end <= to) return change(whole);
		const [before, rest] = splitSpans([span], from);
		const [inside, after] = splitSpans(readElements(rest).spans, to - Math.max(from, start));
		return [...before, ...inside.flatMap(change), ...after];
	}

	/** What is left of an element that holds inserted or deleted text. */
	private change(holder: XmlElement): XmlElement[] {
		const content = childElements(holder);
		if (takesAway(holder, this.settlement)) return content.flatMap((each) => this.marks(each));
		const kept = isDeletion(holder) ? content.map(restored) : content;
		return this.settled(readElements(kept).spans, EVERYTHING);
	}

	/** What stays of an element that goes: the marks of bookmarks and comments, and of fields that go on outside. */
	private marks(each: XmlElement): XmlElement[] {
		if (isKept(each)) return [each];
		if (each.name !== "w:r") return childElements(each).flatMap((child) => this.marks(child));
		const stays = ({ name }: XmlElement) =>
			name === "w:commentReference" || (this.keepFields && FIELD_PARTS.has(name));
		const kept = childElements(each).filter(stays).map(restoredPart);
		return kept.length === 0 ? [] : [withChildren(each, kept)];
	}
}

/** What stands in a paragraph once the changes in a stretch of it are settled: the same elements where there are none. */
export function settledContent(
	spans: readonly Span[],
	stretch: Stretch,
	settlement: Settlement,
): XmlElement[] {
	const before = spans.map((span) => span.element);
	const plain = new Settler(settlement, false).settled(spans, stretch);
	const breaksField = holdsWholeFields(before) && !holdsWholeFields(plain);
	const settled = breaksField ? new Settler(settlement, true).settled(spans, stretch) : plain;
	const isSame =
		settled.length === before.length && settled.every((each, at) => each === before[at]);
	return isSame ? before : joinRuns(settled);
}

/** How many of a paragraph's characters before an offset are left once the changes in a stretch of it are settled. */
export function lengthLeft(
	spans: readonly Span[],
	offset: number,
	{ from, to }: Stretch,
	settlement: Settlement,
): number {
	const gone = spansWithin(spans).filter(
		({ element: each }) =>
			HOLDERS.has(each.name) && settlement.settles(each) && takesAway(each, settlement),
	);
	const isGone = (at: number) =>
		from <= at && at < to && gone.some(({ start, end }) => start <= at && at < end);
	let left = 0;
	for (let at = 0; at < offset; at += 1) {
		if (!isGone(at)) left += 1;
	}
	return left;
}
