import {
	changeSlide,
	currentPosition,
	currentSlide,
	documentPackage,
	type TextSelection,
} from "./document.ts";
import { editedObject, editedText } from "./object-selection.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { replaceText, replaceWithParagraphs } from "./text-edit.ts";
import { replaceElement, type XmlElement } from "./xml.ts";

/** Where text goes in the edited text, and the formatting it takes there. */
interface Place {
	readonly start: number;
	readonly end: number;
	readonly format: XmlElement | undefined;
	readonly slideNumber: number;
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
	const text = { start: cursor, end: cursor };
	changeSlide(withPart(pack, slide.path, root), { names: new Set([object.name]), text });
}

/** Types over `range` of the edited text, which is the selected text or the text cursor unless given. The cursor goes after what was typed. Does nothing while no text is edited. */
export function typeText(typed: string, range: TextSelection | null = editedText()): void {
	if (typed === "" && range?.start === range?.end) return;
	changeEdited(documentPackage(), range, (body, place) => replaceText(body, { ...place, typed }));
}

/** Puts copied paragraphs in place of the selected text, or at the text cursor, which goes after them. `pack` is the presentation with the parts that they need. */
export function pasteParagraphs(pack: OfficePackage, paragraphs: readonly XmlElement[]): void {
	changeEdited(pack, editedText(), (body, place) => replaceWithParagraphs(body, place, paragraphs));
}
