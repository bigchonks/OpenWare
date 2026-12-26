import {
	DROP_CAP,
	type Inline,
	OBJECT,
	type Piece,
	readElements,
	type Span,
	takesText,
} from "./inline.ts";
import {
	childElements,
	element,
	findChild,
	textInside,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** A stretch of a paragraph's characters. */
export interface Stretch {
	readonly from: number;
	readonly to: number;
}

type Halves = readonly [XmlElement[], XmlElement[]];

/** The marks that end something, which stay with the text before them. */
const ENDS = new Set(["w:bookmarkEnd", "w:commentRangeEnd", "w:permEnd", "w:proofErr"]);
/** The elements without text that deleting the text around them keeps. */
const KEPT = new Set([
	"w:bookmarkStart",
	"w:bookmarkEnd",
	"w:commentRangeStart",
	"w:commentRangeEnd",
	"w:permStart",
	"w:permEnd",
]);

/** Whether an element without text stays where the text around it is deleted. */
export function isKept({ name }: XmlElement): boolean {
	return KEPT.has(name);
}

/** The elements of a run that make a field. */
export const FIELD_PARTS: ReadonlySet<string> = new Set([
	"w:fldChar",
	"w:instrText",
	"w:delInstrText",
]);
/** The elements of a run that are nothing but characters. */
const PLAIN = new Set([
	"w:t",
	"w:delText",
	"w:tab",
	"w:br",
	"w:cr",
	"w:noBreakHyphen",
	"w:softHyphen",
]);

/** A w:t holding `text`. */
export function textElement(text: string, name = "w:t"): XmlElement {
	return element(name, { "xml:space": "preserve" }, [text]);
}

export function isProperties(name: string): boolean {
	return name.endsWith("Pr");
}

/** The elements of a run without its properties. */
export function runContent(run: XmlElement): XmlElement[] {
	return childElements(run).filter((each) => each.name !== "w:rPr");
}

function endsSomething({ element: each }: Span): boolean {
	if (ENDS.has(each.name)) return true;
	if (each.name !== "w:r") return false;
	return runContent(each).every(
		(part) => part.name === "w:commentReference" || part.attributes["w:fldCharType"] === "end",
	);
}

/** Splits an element whose characters stand on both sides of `offset`. */
function splitSpan(span: Span, offset: number): Halves {
	const { element: whole, start, children } = span;
	if (children.length === 0) {
		if (whole.name !== "w:t" && whole.name !== "w:delText") return [[whole], []];
		const text = textInside(whole);
		const at = offset - start;
		return [
			[textElement(text.slice(0, at), whole.name)],
			[textElement(text.slice(at), whole.name)],
		];
	}
	if (whole.name === "mc:AlternateContent") return [[whole], []];
	const properties = children.filter((each) => isProperties(each.element.name));
	const shared = properties.map((each) => each.element);
	const rest = children.filter((each) => !properties.includes(each));
	const [before, after] = splitSpans(rest, offset);
	return [
		[withChildren(whole, [...shared, ...before])],
		[withChildren(whole, [...shared, ...after])],
	];
}

/** Splits what stands in a paragraph at an offset. */
export function splitSpans(spans: readonly Span[], offset: number): Halves {
	const before: XmlElement[] = [];
	const after: XmlElement[] = [];
	for (const span of spans) {
		const empty = span.start === span.end;
		const isBefore = empty
			? span.end < offset || (endsSomething(span) && after.length === 0 && span.end === offset)
			: span.end <= offset;
		if (isBefore) before.push(span.element);
		else if (span.start >= offset) after.push(span.element);
		else {
			const [left, right] = splitSpan(span, offset);
			before.push(...left);
			after.push(...right);
		}
	}
	return [before, after];
}

function sameProperties(one: XmlElement, other: XmlElement): boolean {
	const written = (run: XmlElement) => JSON.stringify(findChild(run, "w:rPr")?.children ?? []);
	return written(one) === written(other);
}

function isPlainRun(run: XmlElement): boolean {
	return run.name === "w:r" && runContent(run).every((each) => PLAIN.has(each.name));
}

function joinTexts(parts: readonly XmlElement[]): XmlElement[] {
	const joined: XmlElement[] = [];
	for (const part of parts) {
		const last = joined.at(-1);
		const isText = part.name === "w:t" || part.name === "w:delText";
		if (last !== undefined && isText && last.name === part.name) {
			joined[joined.length - 1] = textElement(textInside(last) + textInside(part), part.name);
		} else joined.push(part);
	}
	return joined;
}

/** Runs of the same formatting next to each other as one run. */
export function joinRuns(elements: readonly XmlElement[]): XmlElement[] {
	const joined: XmlElement[] = [];
	for (const each of elements) {
		const last = joined.at(-1);
		const fits = last !== undefined && isPlainRun(last) && isPlainRun(each);
		if (fits && sameProperties(last, each)) {
			const own = childElements(last).filter((part) => part.name === "w:rPr");
			const content = joinTexts([...runContent(last), ...runContent(each)]);
			joined[joined.length - 1] = withChildren(last, [...own, ...content]);
		} else joined.push(each);
	}
	return joined;
}

function descendants(parent: XmlElement): XmlElement[] {
	return childElements(parent).flatMap((each) => [each, ...descendants(each)]);
}

/** Whether every field that begins in the elements ends in them. */
export function holdsWholeFields(elements: readonly XmlElement[]): boolean {
	const marks = elements.flatMap(descendants).map((each) => each.attributes["w:fldCharType"]);
	const count = (kind: string) => marks.filter((each) => each === kind).length;
	return count("begin") === count("end");
}

/** The parts of a run that anchor floating objects. */
function anchorParts(run: XmlElement): Set<XmlElement> {
	const pieces = readElements([run]).pieces.filter((piece) => piece.text === "");
	const anchors = new Set(pieces.map((piece) => piece.element));
	const holdsAnchor = (part: XmlElement) =>
		[part, ...descendants(part)].some((each) => anchors.has(each));
	return new Set(runContent(run).filter(holdsAnchor));
}

/** The parts of a deleted run that stay. */
function keptParts(run: XmlElement, keepFields: boolean): XmlElement[] {
	const anchors = anchorParts(run);
	const stays = ({ name }: XmlElement) =>
		name === "w:commentReference" || (keepFields && FIELD_PARTS.has(name));
	return runContent(run).filter((part) => stays(part) || anchors.has(part));
}

/** Elements that stand in a paragraph without the floating objects anchored there, which go with the paragraph. */
export function withoutAnchors(elements: readonly XmlElement[]): XmlElement[] {
	return elements.flatMap((each) => {
		if (takesText({ element: each })) {
			return [withChildren(each, withoutAnchors(childElements(each)))];
		}
		if (each.name !== "w:r") return [each];
		const anchors = anchorParts(each);
		if (anchors.size === 0) return [each];
		const rest = childElements(each).filter((part) => !anchors.has(part));
		return rest.every(({ name }) => name === "w:rPr") ? [] : [withChildren(each, rest)];
	});
}

/** What is left of deleted elements: marks, comments, anchors of floating objects, and parts of fields that go on outside. */
export function remains(elements: readonly XmlElement[], keepFields: boolean): XmlElement[] {
	return elements.flatMap((each) => {
		if (KEPT.has(each.name)) return [each];
		if (each.name !== "w:r") return remains(childElements(each), keepFields);
		const kept = keptParts(each, keepFields);
		const own = childElements(each).filter((part) => part.name === "w:rPr");
		return kept.length === 0 ? [] : [withChildren(each, [...own, ...kept])];
	});
}

/** Whether a change to a stretch stays in a drop cap: one of its letters, all of them, or text typed before them. */
function isInDropCap({ start, end }: Span, { from, to }: Stretch): boolean {
	return start < end && start <= from && (from === to ? to < end : to <= end);
}

/** The element that a change to a stretch stays inside, such as a link with more text than the stretch. */
export function enclosing(spans: readonly Span[], stretch: Stretch): Span | undefined {
	const { from, to } = stretch;
	return spans.find((span) => {
		if (!takesText(span)) return false;
		if (span.element.name === DROP_CAP) return isInDropCap(span, stretch);
		if (from === to) return span.start < from && to < span.end;
		return span.start <= from && to <= span.end && to - from < span.end - span.start;
	});
}

/** What stands in a paragraph with what one of its elements holds, but for that one's own properties, changed. */
export function withInside(
	spans: readonly Span[],
	holder: Span,
	change: (inside: readonly Span[]) => readonly XmlElement[],
): XmlElement[] {
	const own = holder.children.filter((each) => isProperties(each.element.name));
	const rest = holder.children.filter((each) => !own.includes(each));
	const inside = [...own.map((each) => each.element), ...change(rest)];
	return spans.map((span) => (span === holder ? withChildren(span.element, inside) : span.element));
}

/** What stands in a paragraph with `added` in place of a stretch of its characters. */
export function replaceStretch(
	spans: readonly Span[],
	stretch: Stretch,
	added: readonly XmlElement[],
): XmlElement[] {
	const holder = enclosing(spans, stretch);
	if (holder !== undefined) {
		return withInside(spans, holder, (inside) => replaceStretch(inside, stretch, added));
	}
	const [before, rest] = splitSpans(spans, stretch.from);
	const length = stretch.to - stretch.from;
	const [removed, after] = length === 0 ? [[], rest] : splitSpans(readElements(rest).spans, length);
	const left = remains(removed, !holdsWholeFields(removed));
	const edges = [...before.slice(-1), ...added, ...left, ...after.slice(0, 1)];
	return [...before.slice(0, -1), ...joinRuns(edges), ...after.slice(1)];
}

/** Whether a stretch holds any of an element's characters, or for one without any goes on around it. */
function isTouched({ start, end }: Span, { from, to }: Stretch): boolean {
	return start === end ? from < start && end < to : start < to && from < end;
}

/** A run with other properties of its own. */
export function withOwnProperties(run: XmlElement, own: XmlElement | undefined): XmlElement {
	return withChildren(run, [...(own === undefined ? [] : [own]), ...runContent(run)]);
}

/** What a change makes of a run's own properties, undefined standing for none. */
export type PropertiesChange = (own: XmlElement | undefined) => XmlElement | undefined;

/** The parts of a run before, in and after a stretch, the one in it with other properties. */
function formatRun(span: Span, { from, to }: Stretch, change: PropertiesChange): XmlElement[] {
	const changed = change(findChild(span.element, "w:rPr"));
	const [before, rest] = splitSpans([span], from);
	const [inside, after] = splitSpans(readElements(rest).spans, to - Math.max(from, span.start));
	return [...before, ...inside.map((run) => withOwnProperties(run, changed)), ...after];
}

/** What stands in a paragraph with the own properties of the runs of a stretch changed. */
export function formatStretch(
	spans: readonly Span[],
	stretch: Stretch,
	change: PropertiesChange,
): XmlElement[] {
	const formatted = spans.flatMap((span) => {
		const { element: whole, children } = span;
		if (!isTouched(span, stretch)) return [whole];
		if (whole.name === "w:r") return formatRun(span, stretch, change);
		if (children.length === 0 || whole.name === "mc:AlternateContent") return [whole];
		return [withChildren(whole, formatStretch(children, stretch, change))];
	});
	return joinRuns(formatted);
}

/** Text without the characters a file cannot hold. */
export function cleanText(text: string): string {
	return text
		.replace(/\r\n?/g, "\n")
		.replace(/\p{Cc}|[\uFFFE\uFFFF]/gu, (character) =>
			/[\t\n\v\f]/.test(character) ? character : "",
		);
}

/** The codes that breaks are typed as. Text from outside never holds the last two, which cleanText leaves out. */
export const PAGE_BREAK = "\f";
export const COLUMN_BREAK = "\u000E";
export const WRAPPING_BREAK = "\u000F";

/** The characters that a run holds as elements of their own. */
const OWN_ELEMENTS: Readonly<Record<string, XmlElement>> = {
	"\u2011": element("w:noBreakHyphen"),
	"\u00AD": element("w:softHyphen"),
	"\t": element("w:tab"),
	"\v": element("w:br"),
	[PAGE_BREAK]: element("w:br", { "w:type": "page" }),
	[COLUMN_BREAK]: element("w:br", { "w:type": "column" }),
	[WRAPPING_BREAK]: element("w:br", { "w:type": "textWrapping", "w:clear": "all" }),
};

/** Finds each character of OWN_ELEMENTS as a part of its own. */
const OWN_CHARACTERS = new RegExp(`([${Object.keys(OWN_ELEMENTS).join("")}])`);

/** A run of one line of text with the formatting `properties`, or none for no text. */
export function textRuns(text: string, properties: XmlElement | undefined): XmlElement[] {
	const parts = text.split(OWN_CHARACTERS).filter((part) => part !== "");
	if (parts.length === 0) return [];
	const content = parts.map((part) => OWN_ELEMENTS[part] ?? textElement(part));
	const own = properties === undefined ? [] : [properties];
	return [element("w:r", {}, [...own, ...content])];
}

/** A run's own properties without the changes tracked in them, or undefined when that leaves none. */
export function plainProperties(properties: XmlElement | undefined): XmlElement | undefined {
	const kept = childElements(properties).filter(
		(each) => !["w:rPrChange", "w:ins", "w:del", "w:moveFrom", "w:moveTo"].includes(each.name),
	);
	return kept.length === 0 ? undefined : element("w:rPr", {}, kept);
}

/** Whether typing next to a piece goes on in its formatting, as it does not after a link or a note's mark. */
function passesOn(piece: Piece): boolean {
	return !piece.inLink && piece.text !== OBJECT && piece.text !== "";
}

/** The properties of the run that text typed in place of a stretch takes them from. */
export function propertiesFor({ pieces }: Inline, { from, to }: Stretch): XmlElement | undefined {
	const isAt = (piece: Piece, offset: number) =>
		piece.start <= offset && offset < piece.start + piece.text.length;
	const inLink = pieces.find((piece) => piece.inLink && piece.start < from && isAt(piece, from));
	const usable = pieces.filter(passesOn);
	const isPastDropCap = !pieces.some(
		(piece) => piece.inDropCap && piece.start + piece.text.length > from,
	);
	const before = usable.findLast(
		(piece) => piece.start < from && !(piece.inDropCap && isPastDropCap),
	);
	const after = usable.find((piece) => piece.start + piece.text.length > from);
	const selected = usable.find((piece) => isAt(piece, from));
	const source = from === to ? (inLink ?? before ?? after) : (selected ?? before ?? after);
	return plainProperties(findChild(source?.run, "w:rPr"));
}
