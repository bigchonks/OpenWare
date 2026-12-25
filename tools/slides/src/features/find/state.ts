import type { SlidesFoundMatch } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { givenText, optionalFlag, optionalText } from "../../model/arguments.ts";
import { changeNotesBody } from "../../model/change-notes.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import {
	changeSlides,
	currentPosition,
	currentSlide,
	documentPackage,
	notesSelection,
	numberAt,
	selectInNotes,
	selectSlide,
	slides,
	type TextRange,
} from "../../model/document.ts";
import {
	actedText,
	editedCell,
	editedObject,
	editedText,
	everyObject,
	selectedObjects,
	selectText,
	textHolders,
} from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { type OfficePackage, readPart, withPart } from "../../model/package.ts";
import type { DrawnSlide } from "../../model/presentation.ts";
import { switchView } from "../../model/switch-view.ts";
import type { CellSelection } from "../../model/table.ts";
import { cellObject, shownCells } from "../../model/table-cells.ts";
import { plainText } from "../../model/text.ts";
import { textBody, withTextBody } from "../../model/text-body.ts";
import { replaceText } from "../../model/text-edit.ts";
import { setNotesShown, view } from "../../model/view.ts";
import { replaceElements, type XmlElement } from "../../model/xml.ts";
import { isSameRange } from "../../shared/is-same-range.ts";
import { t } from "../../text.ts";
import { matchesIn, type Search } from "./logic/matches-in.ts";

/** What the Replace dialog holds. The Find dialog holds the same but for the text to put in. */
export interface FindSettings extends Search {
	readonly replaceWith: string;
}

/** A text that a search goes through: that of an object or a table's cell, or a slide's notes. */
interface Searched {
	/** The slide's position, from 1. */
	readonly position: number;
	/** What holds the text, or null for the notes. */
	readonly holder: DrawnObject | null;
	/** Where the text is in a table. */
	readonly cells?: CellSelection;
	readonly text: string;
}

/** Characters of one of the texts. */
interface Found extends TextRange {
	readonly searched: Searched;
}

/** Where a search goes on from: one of the texts, by index, and what is selected in it. */
interface From extends TextRange {
	readonly index: number;
}

/** What to call the notes in the result of a search, whatever the language. */
const NOTES = "notes";

/** The Find dialog, which the Replace dialog is another form of. */
export const findDialog = commandDialog();

/** Whether the dialog is the Replace dialog. */
const [asksToReplace, setAsksToReplace] = createSignal(false);
/** How many times the dialog was asked for, also while it was open. */
const [openings, setOpenings] = createSignal(0);

export { asksToReplace, openings, setAsksToReplace };

/** Opens the Find or the Replace dialog. One that is open already becomes the other. */
export function openFind(form: "find" | "replace"): void {
	batch(() => {
		setAsksToReplace(form === "replace");
		findDialog.open();
		setOpenings((count) => count + 1);
	});
}

/** The selected text, or empty when there is none or it goes on past its line, which no box can hold. */
export function selectedWords(): string {
	const notes = notesSelection();
	const { start, end } = notes ?? actedText() ?? { start: 0, end: 0 };
	const text = notes === null ? plainText(editedObject()?.text ?? null) : currentSlide()?.notes;
	const words = text?.slice(start, end) ?? "";
	return /[\n\v]/.test(words) ? "" : words;
}

function optionsOf(args: Arguments): Pick<Search, "matchCase" | "wholeWords"> {
	return {
		matchCase: optionalFlag(args, "matchCase") ?? false,
		wholeWords: optionalFlag(args, "wholeWords") ?? false,
	};
}

function searchOf(args: Arguments): Search {
	return { findWhat: givenText(args, "findWhat"), ...optionsOf(args) };
}

/** What the Find dialog shows as it opens, with the selected text to find, then what is `typed`. */
function findSettings(typed: Arguments): Search {
	return { findWhat: optionalText(typed, "findWhat") ?? selectedWords(), ...optionsOf(typed) };
}

/** What the Replace dialog shows as it opens, then what is `typed`. */
export function replaceSettings(typed: Arguments): FindSettings {
	return { ...findSettings(typed), replaceWith: optionalText(typed, "replaceWith") ?? "" };
}

/** The texts of an object: its own, or those of a table's cells. */
function textsOf(object: DrawnObject, position: number): Searched[] {
	if (object.table === null) {
		return textHolders(object).map((holder) => ({
			position,
			holder,
			text: plainText(holder.text),
		}));
	}
	return shownCells(object.table).map((cell) => ({
		position,
		holder: cellObject(object, cell),
		cells: { cursor: { row: cell.row, column: cell.column } },
		text: plainText(cell.text),
	}));
}

/** The texts of a slide in the order that a search goes through them, its notes last. */
function textsOn(slide: DrawnSlide, position: number): Searched[] {
	const texts = everyObject(slide.objects).flatMap((object) => textsOf(object, position));
	return [...texts, { position, holder: null, text: slide.notes }];
}

function searchedTexts(): Searched[] {
	return slides().flatMap((slide, index) => textsOn(slide, index + 1));
}

/** Whether an object's text is the one that is edited, or else belongs to an object that is selected. */
function isActive({ holder, cells }: Searched): boolean {
	if (holder === null) return false;
	if (editedText() === null) return selectedObjects().some(({ name }) => name === holder.name);
	const cell = editedCell();
	const isSameCell = cell?.row === cells?.cursor.row && cell?.column === cells?.cursor.column;
	return holder.name === editedObject()?.name && isSameCell;
}

/** Where the text cursor or the selection is among `texts`; the start of the current slide where nothing is selected. */
function searchStart(texts: readonly Searched[]): From {
	const [position, notes] = [currentPosition(), notesSelection()];
	const isHere = (each: Searched) =>
		each.position === position && (notes === null ? isActive(each) : each.holder === null);
	const index = texts.findIndex(isHere);
	if (index === -1) {
		const first = texts.findIndex((each) => each.position === position);
		return { index: Math.max(0, first), start: 0, end: 0 };
	}
	const { start, end } = notes ?? editedText() ?? { start: 0, end: 0 };
	return { index, start, end };
}

/** The first match after `from`, going on from the first text after the last, and round to where it started. */
function nextMatch(texts: readonly Searched[], from: From, search: Search): Found | undefined {
	const order = [...texts.slice(from.index), ...texts.slice(0, from.index + 1)];
	for (const [at, searched] of order.entries()) {
		const [match] = matchesIn(searched.text, search, at === 0 ? from.end : 0);
		if (match !== undefined) return { searched, ...match };
	}
	return undefined;
}

/** Selects characters, on their slide, in a view that shows them. */
function select({ searched, start, end }: Found): void {
	const { position, holder, cells } = searched;
	batch(() => {
		if (holder !== null && view() === "notes-page") switchView("normal");
		if (position !== currentPosition()) selectSlide(position, "single");
		if (holder !== null) {
			selectText(holder.name, { start, end }, cells);
			return;
		}
		setNotesShown(true);
		selectInNotes({ start, end });
	});
}

function notFound(): Error {
	return new Error(t("find.not-found"));
}

/** Selects the next match. Throws, leaving the selection as it is, when there is none. */
function findNext(search: Search): SlidesFoundMatch {
	const texts = searchedTexts();
	const found = nextMatch(texts, searchStart(texts), search);
	if (found === undefined) throw notFound();
	select(found);
	const { searched, start, end } = found;
	return { slide: searched.position, object: searched.holder?.name ?? NOTES, start, end };
}

/** A p:txBody with `typed` in place of some of its text. The last goes first, as it moves none of the others. */
function withReplaced(
	body: XmlElement,
	ranges: readonly TextRange[],
	edit: { readonly typed: string; readonly slideNumber: number },
): XmlElement {
	return ranges.reduceRight(
		(current, { start, end }) =>
			replaceText(current, { start, end, ...edit, keepsTabs: true }).body,
		body,
	);
}

/** The matches of a slide to replace, by the texts that they are in. */
type Matches = ReadonlyMap<Searched, readonly TextRange[]>;

/** The package with `typed` in place of matches on the slide at `position`. */
function withSlideReplaced(
	pack: OfficePackage,
	position: number,
	{ matches, typed }: { matches: Matches; typed: string },
): OfficePackage {
	const path = slides()[position - 1]?.path;
	if (path === undefined) return pack;
	const edit = { typed, slideNumber: numberAt(position) };
	const changed = new Map<XmlElement, XmlElement>();
	let next = pack;
	for (const [{ holder }, ranges] of matches) {
		if (holder === null) {
			next = changeNotesBody(next, path, (body) => withReplaced(body, ranges, edit));
		} else {
			const body = withReplaced(textBody(holder.source), ranges, edit);
			changed.set(holder.source, withTextBody(holder.source, body));
		}
	}
	return withPart(next, path, replaceElements(readPart(next, path), changed));
}

/** Puts `typed` in place of matches, in one change to the presentation. */
function replaceMatches(matches: Matches, typed: string): void {
	const pack = documentPackage();
	if (pack === null) return;
	const positions = new Set([...matches.keys()].map(({ position }) => position));
	const changed = [...positions].reduce((current, position) => {
		const own = [...matches].filter(([searched]) => searched.position === position);
		return withSlideReplaced(current, position, { matches: new Map(own), typed });
	}, pack);
	changeSlides(changed);
}

/** Replaces the selected match, and selects the next one. After the last one the text cursor stays behind what was put in. */
function replaceMatch(at: From, searched: Searched, { replaceWith, ...search }: FindSettings) {
	batch(() => {
		replaceMatches(new Map([[searched, [at]]]), replaceWith);
		const texts = searchedTexts();
		const now = texts[at.index] ?? searched;
		// What was put in may be shorter than what was given, without the characters that no text can hold.
		const cursor = at.end + now.text.length - searched.text.length;
		const from = { index: at.index, start: cursor, end: cursor };
		select(nextMatch(texts, from, search) ?? { ...from, searched: now });
	});
}

function replace(args: Arguments): void {
	const search = searchOf(args);
	const replaceWith = givenText(args, "replaceWith");
	const texts = searchedTexts();
	const at = searchStart(texts);
	const searched = texts[at.index];
	const [match] = matchesIn(searched?.text ?? "", search, at.start);
	if (searched === undefined || !isSameRange(match, at)) findNext(search);
	else replaceMatch(at, searched, { ...search, replaceWith });
}

/** Puts the text cursor where the selection ended, as the text selected before may have changed. */
function collapseSelection(end: number): void {
	const [notes, edited] = [notesSelection(), editedObject()];
	if (notes === null && edited === undefined) return;
	const text = notes === null ? plainText(edited?.text ?? null) : (currentSlide()?.notes ?? "");
	const cursor = Math.min(end, text.length);
	const range = { start: cursor, end: cursor };
	if (notes !== null) selectInNotes(range);
	else if (edited !== undefined) selectText(edited.name, range);
}

/** Replaces every match. Gives how many there were. Throws when there are none. */
function replaceAll(args: Arguments): number {
	const search = searchOf(args);
	const replaceWith = givenText(args, "replaceWith");
	const matches = new Map(
		searchedTexts()
			.map((searched) => [searched, matchesIn(searched.text, search)] as const)
			.filter(([, found]) => found.length > 0),
	);
	if (matches.size === 0) throw notFound();
	const { end } = notesSelection() ?? editedText() ?? { end: 0 };
	batch(() => {
		replaceMatches(matches, replaceWith);
		collapseSelection(end);
	});
	return [...matches.values()].reduce((total, found) => total + found.length, 0);
}

/** A command on the text of the slides, which Slide Sorter does not show. */
function onTexts(run: Command["run"], dialog: Command["dialog"]): Command {
	return {
		run,
		disabled: () => slides().length === 0 || view() === "slide-sorter",
		...(dialog && { dialog }),
	};
}

export const commands: Commands = {
	"edit.find": onTexts(
		(args) => findNext(searchOf(args)),
		(typed) => ({ ...findSettings(typed) }),
	),
	"edit.replace": onTexts(replace, (typed) => ({ ...replaceSettings(typed) })),
	"edit.replace-all": onTexts(replaceAll, (typed) => ({ ...replaceSettings(typed) })),
};
