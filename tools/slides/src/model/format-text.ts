import type { SlidesTextFormat } from "@openware/tool-sdk/headless";
import {
	changeSlides,
	currentPosition,
	currentSlide,
	documentPackage,
	type TextRange,
	type TextSelection,
} from "./document.ts";
import {
	editedObject,
	editedText,
	everyObject,
	selectedObjects,
	selectText,
} from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { readPart, withPart } from "./package.ts";
import { type DrawnText, plainText, readFormat } from "./text.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { changeFormat, typedFormat } from "./text-edit.ts";
import { element, replaceElement, type XmlElement } from "./xml.ts";

/** Characters that are formatted alike; an empty paragraph has none, only the format typed into it. */
interface FormattedPart extends TextRange {
	readonly format: SlidesTextFormat;
}

/** Some of an object's text that a text command acts on. */
interface FormattedText {
	readonly object: DrawnObject;
	readonly parts: readonly FormattedPart[];
	/** The text cursor, where the command formats no text but what is typed next. */
	readonly cursor?: TextSelection;
}

/** Changes run properties, given the formatting that the text shows. */
export type FormatChange = (properties: XmlElement, format: SlidesTextFormat) => XmlElement;

const WORDS = /[\p{L}\p{M}\p{N}_'’]+/gu;

/** The parts of a text that are formatted alike, in order. */
function partsOf(text: DrawnText): FormattedPart[] {
	const parts: FormattedPart[] = [];
	let start = 0;
	for (const { runs, end: format } of text.paragraphs) {
		if (runs.length === 0) parts.push({ start, end: start, format });
		for (const run of runs) {
			parts.push({ start, end: start + run.text.length, format: run });
			start += run.text.length;
		}
		start += 1;
	}
	return parts;
}

/** What `range` covers of the parts. */
function partsWithin(parts: readonly FormattedPart[], range: TextRange): FormattedPart[] {
	return parts
		.map(({ start, end, format }) => ({
			start: Math.max(start, range.start),
			end: Math.min(end, range.end),
			format,
			isEmpty: start === end,
		}))
		.filter(({ start, end, isEmpty }) => start < end || (isEmpty && start === end));
}

/** The word that a text cursor is inside, or undefined while it is at a word's edge or outside one. */
function wordAround(text: string, cursor: number): TextRange | undefined {
	for (const { index, 0: word } of text.matchAll(WORDS)) {
		const end = index + word.length;
		if (index < cursor && cursor < end) return { start: index, end };
	}
	return undefined;
}

/** The formatting that text typed at the cursor takes. */
function formatAt(parts: readonly FormattedPart[], cursor: TextSelection): SlidesTextFormat {
	const at = cursor.start;
	const part =
		parts.find(({ start, end }) => (start < at && at <= end) || (start === at && end === at)) ??
		parts.find(({ start }) => start === at);
	const colours = currentSlide()?.colours;
	if (part === undefined || colours === undefined) throw new Error("The cursor is in no text");
	return cursor.typing === undefined
		? part.format
		: readFormat([cursor.typing], colours, part.format);
}

/** What a text command acts on in the text being edited: what is selected, else the word around the cursor, else what is typed next. */
function editedParts(object: DrawnObject, text: DrawnText, selection: TextSelection) {
	const parts = partsOf(text);
	const isCursor = selection.start === selection.end;
	const range = isCursor ? wordAround(plainText(text), selection.start) : selection;
	const covered = partsWithin(parts, range ?? selection);
	if (covered.length > 0) return { object, parts: covered };
	const format = formatAt(parts, selection);
	return { object, parts: [{ ...selection, format }], cursor: selection };
}

/** The objects whose text is formatted while none is edited: the selected ones and those in the selected groups. */
function objectsWithText(): DrawnObject[] {
	const objects = new Set(everyObject(selectedObjects()));
	return [...objects].filter((object) => object.text !== null);
}

/** Whether text commands have anything to act on. */
export function hasFormattedText(): boolean {
	return editedObject() !== undefined || objectsWithText().length > 0;
}

/** The text that text commands act on: that of the object being edited, or all the text of the selected objects. */
function formattedTexts(): FormattedText[] {
	const [edited, selection] = [editedObject(), editedText()];
	if (edited?.text && selection !== null) return [editedParts(edited, edited.text, selection)];
	return objectsWithText().map((object) => ({
		object,
		parts: object.text === null ? [] : partsOf(object.text),
	}));
}

/** The formats of the text that text commands act on. Empty paragraphs count only where there is nothing else. */
export function formatsNow(): SlidesTextFormat[] {
	const parts = formattedTexts().flatMap((text) => text.parts);
	const filled = parts.filter((part) => part.start < part.end);
	return (filled.length > 0 ? filled : parts).map((part) => part.format);
}

/** A shape with some of its text formatted. */
function formatShape({ object, parts }: FormattedText, change: FormatChange): XmlElement {
	const shape = object.source;
	const slideNumber = currentPosition() ?? 0;
	const body = parts.reduce(
		(current, { start, end, format }) =>
			changeFormat(current, {
				start,
				end,
				slideNumber,
				change: (properties) => change(properties, format),
			}),
		textBody(shape),
	);
	return withTextBody(shape, body);
}

/** Changes the formatting of the text typed next at the cursor. */
function formatTyping(
	{ object, parts }: FormattedText,
	cursor: TextSelection,
	change: FormatChange,
) {
	const [part] = parts;
	if (part === undefined) return;
	const body = textBody(object.source);
	const usual = typedFormat(body, { ...cursor, slideNumber: currentPosition() ?? 0 });
	const properties = cursor.typing ?? usual ?? element("a:rPr");
	selectText(object.name, { ...cursor, typing: change(properties, part.format) });
}

/** Changes the formatting of the text that text commands act on. */
export function formatText(change: FormatChange): void {
	const texts = formattedTexts();
	const [only] = texts;
	if (only?.cursor !== undefined) {
		formatTyping(only, only.cursor, change);
		return;
	}
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined || only === undefined) return;
	const root = texts.reduce(
		(current, text) => replaceElement(current, text.object.source, formatShape(text, change)),
		readPart(pack, slide.path),
	);
	changeSlides(withPart(pack, slide.path, root));
}
