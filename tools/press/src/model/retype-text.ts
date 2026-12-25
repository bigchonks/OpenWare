import {
	joinRuns,
	plainProperties,
	type Stretch,
	splitSpans,
	textElement,
	textRuns,
} from "./edit-inline.ts";
import { contentOf, readElements, type Span } from "./inline.ts";
import { paragraphWith, propertiesIn } from "./paragraph-parts.ts";
import { changeElement, deleteTracked, isOwnInsertion, joinChanges } from "./tracked-inline.ts";
import type { Stamp } from "./tracking.ts";
import { childElements, findChild, withChildren, type XmlElement } from "./xml.ts";

// Text that gives way to other text just as long in the place where it stands: in its run, its link and its field.

/** A stretch of a paragraph that one w:t of a run holds, and the text that takes its place. */
export interface Retyping extends Stretch {
	readonly text: string;
	readonly run: XmlElement;
}

/** An element cut out of what stands in a paragraph, with what is left of it on both sides. */
function cutOut(span: Span, { from, to }: Stretch) {
	const [before, rest] = splitSpans([span], from);
	const [inside, after] = splitSpans(readElements(rest).spans, to - from);
	return { before, inside, after };
}

/** A run with other text in the one w:t of it that holds any. */
function withText(run: XmlElement, text: string): XmlElement {
	const isText = (each: XmlElement) => each.name === "w:t" && each.children.length > 0;
	return withChildren(
		run,
		childElements(run).map((each) => (isText(each) ? textElement(text) : each)),
	);
}

/** A stretch as deleted text, with the new text inserted after it in the same formatting. */
function replacedTracked(
	inside: readonly XmlElement[],
	{ text, run }: Retyping,
	stamp: Stamp,
): XmlElement[] {
	const deleted = deleteTracked(readElements(inside).spans, { from: 0, to: text.length }, stamp);
	const typed = textRuns(text, plainProperties(findChild(run, "w:rPr")));
	return [...deleted, changeElement("w:ins", stamp, typed)];
}

/** What becomes of the element that holds all of a stretch. */
function retypedSpan(span: Span, change: Retyping, stamp: Stamp | undefined): XmlElement[] {
	const { element: whole, children } = span;
	if (stamp !== undefined && isOwnInsertion(whole, stamp)) {
		return [withChildren(whole, retyped(children, change, undefined))];
	}
	const isReplaced = stamp !== undefined && ["w:r", "w:ins"].includes(whole.name);
	if (whole.name !== "w:r" && !isReplaced) {
		return [withChildren(whole, retyped(children, change, stamp))];
	}
	const { before, inside, after } = cutOut(span, change);
	const middle = isReplaced
		? replacedTracked(inside, change, stamp)
		: inside.map((run) => withText(run, change.text));
	return [...before, ...middle, ...after];
}

/** What stands in a paragraph once a stretch of it is retyped, as a tracked change where there is a stamp to record it with. */
function retyped(spans: readonly Span[], change: Retyping, stamp: Stamp | undefined): XmlElement[] {
	const elements = spans.flatMap((span) => {
		const isAround = span.start <= change.from && change.to <= span.end;
		return isAround ? retypedSpan(span, change, stamp) : [span.element];
	});
	return stamp === undefined ? joinRuns(elements) : joinChanges(elements, stamp);
}

/** A paragraph with stretches of its text retyped, which come in the order of the text and do not overlap. */
export function retypeParagraph(
	paragraph: XmlElement,
	changes: readonly Retyping[],
	stamp: Stamp | undefined,
): XmlElement {
	// From the last one back, so that the offsets of those before it still hold.
	const content = changes.reduceRight(
		(elements, change) => retyped(readElements(elements).spans, change, stamp),
		contentOf(paragraph),
	);
	return paragraphWith(paragraph.attributes, propertiesIn(paragraph), content);
}
