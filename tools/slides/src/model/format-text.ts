import type { SlidesTextFormat } from "@openware/tool-sdk/headless";
import { changeNotesBody } from "./change-notes.ts";
import {
	changeSlides,
	currentNumber,
	currentSlide,
	documentPackage,
	notesSelection,
	selectInNotes,
	type TextRange,
	type TextSelection,
} from "./document.ts";
import { notesBody } from "./notes-page.ts";
import { actedText, editedObject, selectText, textObjects } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { type DrawnText, plainText, readFormat } from "./text.ts";
import { changeBodies, textBody } from "./text-body.ts";
import { changeFormat, typedFormat } from "./text-edit.ts";
import { element, type XmlElement } from "./xml.ts";

/** Characters that are formatted alike; an empty paragraph has none, only the format typed into it. */
interface FormattedPart extends TextRange {
	readonly format: SlidesTextFormat;
}

/** Some of an object's text that a text command acts on. */
export interface FormattedText {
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

/** The text that text commands act on in the current slide's notes, or undefined while they are not being edited. */
function notesParts(): FormattedText | undefined {
	const [body, selection] = [notesBody(currentSlide()?.notesPage), notesSelection()];
	if (!body?.text || selection === null) return undefined;
	return editedParts(body, body.text, selection);
}

/** Whether text commands have anything to act on. */
export function hasFormattedText(): boolean {
	return textObjects().length > 0 || notesParts() !== undefined;
}

/** The text that text commands act on: that of the object or notes being edited, or all the text of the selected objects. */
export function formattedTexts(): FormattedText[] {
	const notes = notesParts();
	if (notes !== undefined) return [notes];
	const [edited, selection] = [editedObject(), actedText()];
	if (edited?.text && selection !== null) return [editedParts(edited, edited.text, selection)];
	return textObjects().map((object) => ({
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

/** A p:txBody with some of its text formatted. */
function formatParts(body: XmlElement, { parts }: FormattedText, change: FormatChange): XmlElement {
	const slideNumber = currentNumber();
	return parts.reduce(
		(current, { start, end, format }) =>
			changeFormat(current, {
				start,
				end,
				slideNumber,
				change: (properties) => change(properties, format),
			}),
		body,
	);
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
	const usual = typedFormat(body, { ...cursor, slideNumber: currentNumber() });
	const properties = cursor.typing ?? usual ?? element("a:rPr");
	const selection = { ...cursor, typing: change(properties, part.format) };
	if (notesSelection() === null) selectText(object.name, selection);
	else selectInNotes(selection);
}

/** Changes the text of the current slide's notes. */
function changeNotes(change: (body: XmlElement) => XmlElement): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	changeSlides(changeNotesBody(pack, slide.path, change));
}

/** Changes texts that text commands act on, in one change to the presentation. */
export function changeTexts(
	texts: readonly FormattedText[],
	change: (body: XmlElement, text: FormattedText) => XmlElement,
): void {
	const [only] = texts;
	if (only !== undefined && notesSelection() !== null) changeNotes((body) => change(body, only));
	else changeBodies(texts, change);
}

/** Changes the formatting of the text that text commands act on. */
export function formatText(change: FormatChange): void {
	const texts = formattedTexts();
	const [only] = texts;
	if (only?.cursor !== undefined) {
		formatTyping(only, only.cursor, change);
		return;
	}
	changeTexts(texts, (body, text) => formatParts(body, text, change));
}
