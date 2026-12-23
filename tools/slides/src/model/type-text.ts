import {
	changeSlide,
	currentPosition,
	currentSlide,
	documentPackage,
	type TextSelection,
} from "./document.ts";
import { editedObject, editedText } from "./object-selection.ts";
import { readPart, withPart } from "./package.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { replaceText } from "./text-edit.ts";
import { replaceElement } from "./xml.ts";

/** Types over `range` of the edited text, which is the selected text or the text cursor unless given. The cursor goes after what was typed. Does nothing while no text is edited. */
export function typeText(typed: string, range: TextSelection | null = editedText()): void {
	const [pack, slide, object] = [documentPackage(), currentSlide(), editedObject()];
	if (pack === null || slide === undefined || object === undefined || range === null) return;
	if (typed === "" && range.start === range.end) return;
	const shape = object.source;
	const { body, cursor } = replaceText(textBody(shape), {
		start: range.start,
		end: range.end,
		typed,
		format: range.typing,
		slideNumber: currentPosition() ?? 0,
	});
	const root = replaceElement(readPart(pack, slide.path), shape, withTextBody(shape, body));
	const text = { start: cursor, end: cursor };
	changeSlide(withPart(pack, slide.path, root), { names: new Set([object.name]), text });
}
