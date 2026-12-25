import { batch } from "solid-js";
import {
	currentNumber,
	notesSelection,
	objectSelection,
	selectInNotes,
	selectOnSlide,
} from "./document.ts";
import { changeTexts, type FormattedText, formattedTexts } from "./format-text.ts";
import { actedText } from "./object-selection.ts";
import { textBody } from "./text-body.ts";
import { type CharacterChange, changeCharacters, charactersOf } from "./text-edit.ts";
import type { XmlElement } from "./xml.ts";

/** A p:txBody with the characters changed that text commands act on in it. */
function withCharacters(
	body: XmlElement,
	{ parts }: FormattedText,
	change: CharacterChange,
): XmlElement {
	const [first, last] = [parts[0], parts.at(-1)];
	if (first === undefined || last === undefined) return body;
	const range = { start: first.start, end: last.end, slideNumber: currentNumber() };
	return changeCharacters(body, { ...range, change });
}

/** The characters of a text now, and as `change` leaves them. */
function charactersAround(text: FormattedText, change: CharacterChange) {
	const body = textBody(text.object.source);
	const slideNumber = currentNumber();
	return {
		before: charactersOf(body, slideNumber),
		after: charactersOf(withCharacters(body, text, change), slideNumber),
	};
}

/** The texts that text commands act on and `change` makes different. A text cursor outside of a word has none. */
function changedTexts(change: CharacterChange): FormattedText[] {
	return formattedTexts().filter((text) => {
		const { before, after } = charactersAround(text, change);
		return text.cursor === undefined && before !== after;
	});
}

/** Keeps the selected characters selected after they became `growth` more. */
function growSelection(growth: number): void {
	const selected = notesSelection() ?? actedText();
	if (selected === null || selected.start === selected.end || growth === 0) return;
	const text = { ...selected, end: selected.end + growth };
	if (notesSelection() === null) selectOnSlide({ ...objectSelection(), text });
	else selectInNotes(text);
}

/** Whether `change` makes any of the text different that text commands act on. */
export function changesActedText(change: CharacterChange): boolean {
	return changedTexts(change).length > 0;
}

/** Changes the characters of the text that text commands act on: what is selected, the word around the text cursor or all the text of the selected objects. */
export function changeActedText(change: CharacterChange): void {
	const texts = changedTexts(change);
	const [first] = texts;
	if (first === undefined) return;
	const { before, after } = charactersAround(first, change);
	batch(() => {
		changeTexts(texts, (body, text) => withCharacters(body, text, change));
		growSelection(after.length - before.length);
	});
}
