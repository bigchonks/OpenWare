import { batch } from "solid-js";
import { changeNotesBody } from "./change-notes.ts";
import {
	changeSlide,
	changeSlides,
	currentNumber,
	currentSlide,
	documentPackage,
	notesSelection,
	objectSelection,
	selectInNotes,
	selectOnSlide,
	type TextSelection,
} from "./document.ts";
import {
	editedCell,
	editedObject,
	editedText,
	selectedCells,
	textObjects,
} from "./object-selection.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { plainText } from "./text.ts";
import { changeBodies, textBody, withTextBody } from "./text-body.ts";
import { replaceText, replaceWithField, replaceWithParagraphs, withoutText } from "./text-edit.ts";
import { replaceElement, type XmlElement } from "./xml.ts";

/** Where text goes in the edited text, and the formatting it takes there. */
interface Place {
	readonly start: number;
	readonly end: number;
	readonly format: XmlElement | undefined;
	readonly slideNumber: number;
}

/** Puts something in place of some of a text. Gives where the text cursor is then too. */
type Replace = (body: XmlElement, place: Place) => { body: XmlElement; cursor: number };

/** Takes the text out of the selected cells, and puts the cursor at the start of the first. */
function clearCells(): void {
	const slideNumber = currentNumber();
	const filled = textObjects().filter(({ text }) => plainText(text) !== "");
	batch(() => {
		changeBodies(
			filled.map((object) => ({ object })),
			(body) => withoutText(body, slideNumber),
		);
		selectOnSlide({ ...objectSelection(), text: { start: 0, end: 0 } });
	});
}

/** Changes the text of the object being edited over `range`, in one change to the presentation `pack`. The cursor goes where `change` tells. Does nothing while no text is edited. */
function changeEdited(
	pack: OfficePackage | null,
	range: TextSelection | null,
	change: Replace,
): void {
	const [slide, object] = [currentSlide(), editedObject()];
	if (pack === null || slide === undefined || object === undefined || range === null) return;
	const shape = object.source;
	const { start, end, typing } = range;
	const place = { start, end, format: typing, slideNumber: currentNumber() };
	const { body, cursor } = change(textBody(shape), place);
	const root = replaceElement(readPart(pack, slide.path), shape, withTextBody(shape, body));
	const cell = editedCell();
	changeSlide(withPart(pack, slide.path, root), {
		names: new Set([object.name]),
		text: { start: cursor, end: cursor },
		cells: cell && { cursor: { row: cell.row, column: cell.column } },
	});
}

/** Changes the current slide's notes over what is selected of them. The cursor goes where `change` tells. */
function changeEditedNotes({ start, end, typing }: TextSelection, change: Replace): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const place = { start, end, format: typing, slideNumber: currentNumber() };
	let cursor = end;
	const changed = changeNotesBody(pack, slide.path, (body) => {
		const replaced = change(body, place);
		cursor = replaced.cursor;
		return replaced.body;
	});
	batch(() => {
		changeSlides(changed);
		selectInNotes({ start: cursor, end: cursor });
	});
}

/** Changes what is selected of the text or the notes being edited. */
function changeSelected(change: Replace): void {
	const notes = notesSelection();
	if (notes === null) changeEdited(documentPackage(), editedText(), change);
	else changeEditedNotes(notes, change);
}

/** Types over what is selected of the text or the notes being edited. */
export function typeOverSelected(typed: string): void {
	changeSelected((body, place) => replaceText(body, { ...place, typed }));
}

/** Puts a field in place of what is selected of the text or the notes being edited. `makeField` gives its a:fld from the a:rPr that text typed there takes. */
export function insertField(makeField: (format: XmlElement | undefined) => XmlElement): void {
	changeSelected((body, place) => replaceWithField(body, place, makeField));
}

/** Types over `range` of the edited text, which is the selected text or the text cursor unless given. The cursor goes after what was typed. Typing nothing over selected cells empties them all. Does nothing while no text is edited. */
export function typeText(typed: string, range: TextSelection | null = editedText()): void {
	if (typed === "" && selectedCells().length > 0) {
		clearCells();
		return;
	}
	if (typed === "" && range?.start === range?.end) return;
	changeEdited(documentPackage(), range, (body, place) => replaceText(body, { ...place, typed }));
}

/** Puts copied paragraphs in place of the selected text, or at the text cursor, which goes after them. `pack` is the presentation with the parts that they need. */
export function pasteParagraphs(pack: OfficePackage, paragraphs: readonly XmlElement[]): void {
	changeEdited(pack, editedText(), (body, place) => replaceWithParagraphs(body, place, paragraphs));
}
