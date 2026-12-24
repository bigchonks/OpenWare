import type { HeadlessSession, PressPlace } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import {
	applyEdit,
	bodySelection,
	currentDocument,
	mode,
	select,
	selection,
} from "../../model/document.ts";
import { insertNote } from "../../model/edit-notes.ts";
import type { PlacedLine } from "../../model/layout.ts";
import { areaInLine } from "../../model/lines.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { type NoteKind, notePlace } from "../../model/note-place.ts";
import { markPlace, type Note, noteAround, noteStart, noteText } from "../../model/notes.ts";
import type { OpenDocument } from "../../model/open-document.ts";
import { isInBody, sameWhere } from "../../model/places.ts";
import { compareSpots, cursorAt, cursorPlace, rangeOf, type Spot } from "../../model/selection.ts";
import { paragraphsWithin } from "../../model/stories.ts";
import { t } from "../../text.ts";

const INSERT = { footnote: "note.insert-footnote", endnote: "note.insert-endnote" } as const;
const NEXT = { footnote: "note.next-footnote", endnote: "note.next-endnote" } as const;
const PREVIOUS = {
	footnote: "note.previous-footnote",
	endnote: "note.previous-endnote",
} as const;
const SHOW = "note.show";

/** The kinds of note by what note.show's area names them. */
const AREAS = { footnotes: "footnote", endnotes: "endnote" } as const;
const AREA_NAMES = ["footnotes", "endnotes"] as const;

// Inserting

/** Where the mark of a new note goes: at the cursor, or after the selected text. */
function insertPlace(): PressPlace | undefined {
	const selected = selection();
	if (selected.kind !== "text") return cursorPlace(selected);
	const { in: where, to, end } = rangeOf(selected);
	return { in: where, paragraph: to, offset: end };
}

function insertName(kind: NoteKind): string {
	return kind === "footnote" ? t("footnotes.insert-footnote") : t("footnotes.insert-endnote");
}

function insert(kind: NoteKind): void {
	const place = insertPlace();
	if (place === undefined) return;
	if (notePlace(place.in) !== undefined) throw new Error(t("problem.note-in-note"));
	if (!isInBody(place.in)) return;
	applyEdit({
		...insertNote(currentDocument(), place, kind),
		name: insertName(kind),
		repeat: () => insert(kind),
	});
}

/** Whether no footnote can be asked for. In a note it can, which is a problem. */
function takesNoFootnote(): boolean {
	const place = insertPlace();
	if (mode() === "Viewing" || place === undefined) return true;
	return !isInBody(place.in) && notePlace(place.in) === undefined;
}

function takesNoEndnote(): boolean {
	const place = insertPlace();
	return mode() === "Viewing" || place === undefined || !isInBody(place.in);
}

// Going from note to note

/** The note that the cursor is in. */
function currentNote(): Note | undefined {
	return noteAround(currentDocument().notes, cursorPlace(selection())?.in ?? null);
}

/** Tells how far a note's mark is after the cursor in the text: less than 0 before it, and 0 right at it. A cursor in a note counts as at the mark of that, and one in another text as where it last was in the body. */
function distanceFromCursor(document: OpenDocument): (note: Note) => number {
	const paragraphs = paragraphsWithin(document.body);
	/** A place as one in a single text that all paragraphs of the body, those in tables too, stand in. */
	const spotOf = (place: PressPlace): Spot => ({
		paragraph: paragraphs.findIndex(
			({ number, story }) => number === place.paragraph && sameWhere(story.where, place.in),
		),
		offset: place.offset,
	});
	const note = currentNote();
	const cursor = note === undefined ? cursorPlace(bodySelection()) : markPlace(note);
	const from = cursor === undefined ? { paragraph: 0, offset: 0 } : spotOf(cursor);
	return (each) => compareSpots(spotOf(markPlace(each)), from);
}

function goTo(place: PressPlace | undefined): void {
	if (place !== undefined) select(cursorAt(place));
}

/** Puts the cursor before the mark of the next note of a kind, or of the one before; it stays where there is none. */
function goBeside(kind: NoteKind, step: 1 | -1): void {
	const document = currentDocument();
	const notes = document.notes[kind];
	const distance = distanceFromCursor(document);
	const beside =
		step > 0
			? notes.find((note) => distance(note) > 0)
			: notes.findLast((note) => distance(note) < 0);
	goTo(beside && markPlace(beside));
}

function stepCommand(kind: NoteKind, step: 1 | -1): Command {
	return { run: () => goBeside(kind, step) };
}

/** The kind of note that Show Notes goes to: the one asked for, or else footnotes where there are any. */
function shownKind({ notes }: OpenDocument, args: Arguments): NoteKind {
	const area = choice(args, "area", { choices: AREA_NAMES, usual: undefined });
	if (area !== undefined) return AREAS[area];
	return notes.footnote.length > 0 ? "footnote" : "endnote";
}

/** Goes from a note to its mark, or from the text to the first note at or after the cursor, or else the last one. */
function show(args: Arguments): void {
	const document = currentDocument();
	const kind = shownKind(document, args);
	const note = currentNote();
	if (note !== undefined) {
		goTo(markPlace(note));
		return;
	}
	const notes = document.notes[kind];
	if (notes.length === 0) {
		throw new Error(kind === "footnote" ? t("problem.no-footnotes") : t("problem.no-endnotes"));
	}
	const distance = distanceFromCursor(document);
	const shown = notes.find((each) => distance(each) >= 0) ?? notes.at(-1);
	goTo(shown && noteStart(shown));
}

function hasNoNotes(): boolean {
	const { footnote, endnote } = currentDocument().notes;
	return footnote.length + endnote.length === 0;
}

export const commands: Commands = {
	[INSERT.footnote]: { run: () => insert("footnote"), disabled: takesNoFootnote },
	[INSERT.endnote]: { run: () => insert("endnote"), disabled: takesNoEndnote },
	[NEXT.footnote]: stepCommand("footnote", 1),
	[PREVIOUS.footnote]: stepCommand("footnote", -1),
	[NEXT.endnote]: stepCommand("endnote", 1),
	[PREVIOUS.endnote]: stepCommand("endnote", -1),
	[SHOW]: { run: show, disabled: hasNoNotes },
};

// The interface

/** Whether the dialog asks which notes Show Notes goes to. */
const [askingArea, setAskingArea] = createSignal(false);

export { askingArea };

export function closeAreaDialog(): void {
	setAskingArea(false);
}

/** Goes to the notes of a kind, or from a note back to its mark. */
export function showNotes(session: HeadlessSession, kind: NoteKind): void {
	void runCommand(session, SHOW, { area: `${kind}s` });
}

/** Runs Show Notes, asking which notes it goes to where the document has both. */
function requestShow(session: HeadlessSession): void {
	const { footnote, endnote } = currentDocument().notes;
	const hasBoth = footnote.length > 0 && endnote.length > 0;
	if (hasBoth && currentNote() === undefined) setAskingArea(true);
	else void runCommand(session, SHOW);
}

/** The Footnotes submenu of the References menu, what a right-click on a note's text offers, and the keys, as the session's state has them now. */
export function footnoteActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const footnote = plain(INSERT.footnote, insertName("footnote"), "Ctrl+Alt+F");
	const endnote = plain(INSERT.endnote, insertName("endnote"), "Ctrl+Alt+D");
	const menu: MenuAction = {
		label: t("footnotes.menu"),
		submenu: [
			footnote,
			endnote,
			plain(NEXT.footnote, t("footnotes.next-footnote")),
			plain(PREVIOUS.footnote, t("footnotes.previous-footnote")),
			plain(NEXT.endnote, t("footnotes.next-endnote")),
			plain(PREVIOUS.endnote, t("footnotes.previous-endnote")),
			{ ...plain(SHOW, t("footnotes.show")), run: () => requestShow(session) },
		],
	};
	const context = (): MenuAction[] => {
		const note = currentNote();
		if (note === undefined) return [];
		const isFootnote = note.kind === "footnote";
		return [plain(SHOW, isFootnote ? t("footnotes.go-to-footnote") : t("footnotes.go-to-endnote"))];
	};
	return { menu, context, keys: { footnote, endnote } };
}

/** The marks of notes in a line of text, each with the text of its note. */
export function noteAreas({ box: { block, line } }: PlacedLine) {
	const { footnote, endnote } = currentDocument().notes;
	return [...footnote, ...endnote]
		.filter(({ paragraph }) => paragraph.element === block.element)
		.flatMap((note) => {
			const area = areaInLine(line, { start: note.offset, end: note.offset + 1 });
			return area === undefined ? [] : [{ ...area, tip: noteText(note) }];
		});
}
