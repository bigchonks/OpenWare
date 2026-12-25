import { batch } from "solid-js";
import { numberFrom, optionalFlag, optionalText } from "../../model/arguments.ts";
import { changeNotesBody } from "../../model/change-notes.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import {
	changeSlides,
	currentPosition,
	currentSlide,
	documentPackage,
	notesSelection,
	numberAt,
	selectInNotes,
	slides,
	type TextRange,
} from "../../model/document.ts";
import { runCommand, type Session } from "../../model/session.ts";
import { onSlide } from "../../model/slide-command.ts";
import { replaceText } from "../../model/text-edit.ts";
import { notesShown, setNotesShown, view } from "../../model/view.ts";
import { t } from "../../text.ts";
import { changedPart } from "./logic/changed-part.ts";

/** What the Notes textbox reads while the current slide has no notes; empty while it has some. */
export function notesPrompt(): string {
	return currentSlide()?.notes === "" ? t("notes.prompt") : "";
}

/** The position an argument gives, or the current slide's when it is left out. Throws when no slide is there. */
function givenPosition(args: Arguments): number {
	if (args.slide === undefined) return currentPosition() ?? 1;
	return numberFrom(args, "slide", { least: 1, most: slides().length });
}

/** Replaces a slide's notes. Only the part that differs is written, so the rest keeps its formatting. */
function setNotes(args: Arguments): void {
	const position = givenPosition(args);
	const text = optionalText(args, "text");
	const [pack, slide] = [documentPackage(), slides()[position - 1]];
	if (text === undefined) throw new Error(t("problem.text", { name: "text" }));
	if (pack === null || slide === undefined || text === slide.notes) return;
	const selection = position === currentPosition() ? notesSelection() : null;
	const changed = changedPart(slide.notes, text, selection?.start);
	const cursor = changed.start + changed.typed.length;
	const edit = {
		...changed,
		slideNumber: numberAt(position),
		keepsTabs: true,
		format: selection?.typing,
	};
	// At once, as the text cursor may lie past the end of the new notes.
	batch(() => {
		changeSlides(changeNotesBody(pack, slide.path, (body) => replaceText(body, edit).body));
		if (selection !== null) selectInNotes({ start: cursor, end: cursor });
	});
}

/** The current slide's notes that are selected, or empty. */
export function selectedNotes(): string {
	const { start, end } = notesSelection() ?? { start: 0, end: 0 };
	return currentSlide()?.notes.slice(start, end) ?? "";
}

/** Types over a range of the current slide's notes, those selected unless given, and puts the text cursor after what was typed. */
export function typeNotes(
	session: Session,
	typed: string,
	range: TextRange | null = notesSelection(),
): void {
	const before = currentSlide()?.notes;
	if (before === undefined || range === null) return;
	const after = before.slice(range.end);
	runCommand(session, "slide.notes", { text: before.slice(0, range.start) + typed + after });
	const cursor = (currentSlide()?.notes.length ?? 0) - after.length;
	selectInNotes({ start: cursor, end: cursor });
}

/** Puts the focus in the notes being edited, after a dialog had it. */
export function focusNotes(): void {
	document
		.querySelector<HTMLElement>(".notes-text [contenteditable]")
		?.focus({ preventScroll: true });
}

export const commands: Commands = {
	"view.notes": {
		run: (args) => setNotesShown(optionalFlag(args, "on") ?? !notesShown()),
		disabled: () => view() !== "normal",
	},
	// It gives the whole notes of one slide.
	"slide.notes": { ...onSlide(setNotes), repeats: () => null },
};
