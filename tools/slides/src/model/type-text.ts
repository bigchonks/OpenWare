import { batch } from "solid-js";
import {
	changeSlide,
	currentPosition,
	currentSlide,
	documentPackage,
	objectSelection,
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
import { replaceText, replaceWithParagraphs, withoutText } from "./text-edit.ts";
import { replaceElement, type XmlElement } from "./xml.ts";

/** Where text goes in the edited text, and the formatting it takes there. */
interface Place {
	readonly start: number;
	readonly end: number;
	readonly format: XmlElement | undefined;
	readonly slideNumber: number;
}

/** Takes the text out of the selected cells, and puts the cursor at the start of the first. */
function clearCells(): void {
	const slideNumber = currentPosition() ?? 0;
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
	change: (body: XmlElement, place: Place) => { body: XmlElement; cursor: number },
): void {
	const [slide, object] = [currentSlide(), editedObject()];
	if (pack === null || slide === undefined || object === undefined || range === null) return;
	const shape = object.source;
	const { start, end, typing } = range;
	const place = { start, end, format: typing, slideNumber: currentPosition() ?? 0 };
	const { body, cursor } = change(textBody(shape), place);
	const root = replaceElement(readPart(pack, slide.path), shape, withTextBody(shape, body));
	const cell = editedCell();
	changeSlide(withPart(pack, slide.path, root), {
		names: new Set([object.name]),
		text: { start: cursor, end: cursor },
		cells: cell && { cursor: { row: cell.row, column: cell.column } },
	});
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
