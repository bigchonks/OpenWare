import { batch, createSignal } from "solid-js";
import { t } from "../text.ts";
import { setCollapsedSections } from "./collapsed-sections.ts";
import { setCollapsedSlides } from "./collapsed-slides.ts";
import { withDatesNow } from "./dates-now.ts";
import { withoutEmptyTextBox } from "./empty-text-box.ts";
import { endModes } from "./end-modes.ts";
import {
	clearHistory,
	dropLastStep,
	type Moment,
	noteOthersChange,
	past,
	recordChange,
} from "./history.ts";
import { contentTypeOf, type OfficePackage, withContentType } from "./package.ts";
import type { ObjectSelection, Place, SlideSelection, TextSelection } from "./place.ts";
import {
	type DrawnSlide,
	type Master,
	mainPart,
	type Presentation,
	readPresentation,
} from "./presentation.ts";
import { isSameContent } from "./same-content.ts";
import type { Section } from "./sections.ts";
import { setUngrouped, ungrouped } from "./ungrouped.ts";
import { resetZooms, savedView, setView, view } from "./view.ts";

export type { TextRange, TextSelection } from "./place.ts";

/** How a click on a thumbnail changes the selection. */
export type SelectMode = "single" | "toggle" | "range";

const NO_OBJECTS: ObjectSelection = { names: new Set(), text: null };
const NO_SLIDES: SlideSelection = { selected: new Set(), current: null, anchor: null };

const [documentName, setDocumentName] = createSignal("");
const [documentPackage, setDocumentPackage] = createSignal<OfficePackage | null>(null);
const [savedPackage, setSavedPackage] = createSignal<OfficePackage | null>(null);
/** Whether the presentation is a file: one it was opened from or saved as. */
const [hasFile, setHasFile] = createSignal(false);
/** The size of that file in bytes as it was opened or last saved, or null while there is none or it is not known. */
const [fileSize, setFileSize] = createSignal<number | null>(null);
const [slideSelection, setSlideSelection] = createSignal(NO_SLIDES);
const [objectSelection, setObjectSelection] = createSignal(NO_OBJECTS);
/** Where the last selection was made: slides in the thumbnail pane, or editor in the slide editor. */
const [selectionPane, setSelectionPane] = createSignal<"slides" | "editor">("slides");
/** The selected text of the current slide's notes, or null while they are not being edited. */
const [notesSelection, setNotesSelection] = createSignal<TextSelection | null>(null);
const [problem, setProblem] = createSignal<string | null>(null);
/** How often the presentation was changed by others, which tells their changes from this person's. */
const [othersChanges, setOthersChanges] = createSignal(0);
/** How many presentations were opened, which tells the open one from those before it. */
const [presentationNumber, setPresentationNumber] = createSignal(0);

export {
	documentName,
	documentPackage,
	fileSize,
	hasFile,
	notesSelection,
	objectSelection,
	othersChanges,
	presentationNumber,
	problem,
	selectionPane,
	setProblem,
};

/** The open presentation, or null while none is open. */
export function presentation(): Presentation | null {
	const pack = documentPackage();
	return pack === null ? null : readPresentation(pack);
}

export function slides(): readonly DrawnSlide[] {
	return presentation()?.slides ?? [];
}

/** The sections of the open presentation, in order. */
export function sections(): readonly Section[] {
	return presentation()?.sections ?? [];
}

/** The position of the current slide, from 1, or null when there are no slides. */
export function currentPosition(): number | null {
	const { current } = slideSelection();
	const index = slides().findIndex((slide) => slide.path === current);
	return index === -1 ? null : index + 1;
}

/** The number that the slide at `position`, from 1, shows where it holds its number. */
export function numberAt(position: number): number {
	return position - 1 + (presentation()?.firstNumber ?? 1);
}

/** The number that the current slide shows where it holds its number, or 0 when there are no slides. */
export function currentNumber(): number {
	const position = currentPosition();
	return position === null ? 0 : numberAt(position);
}

/** The slide the slide editor shows, or undefined when there are no slides. */
export function currentSlide(): DrawnSlide | undefined {
	const { current } = slideSelection();
	return slides().find((slide) => slide.path === current);
}

/** The current slide's master, or the first one while there are no slides. New slides take its layouts. */
export function currentMaster(): Master | undefined {
	return currentSlide()?.master ?? presentation()?.masters[0];
}

export function isSelected(slide: DrawnSlide): boolean {
	return slideSelection().selected.has(slide.path);
}

/** A slide's name in the thumbnail pane: its title, or Slide and its position when it has none. */
export function slideName(slide: DrawnSlide, position: number): string {
	return slide.title === "" ? t("slide.untitled", { number: position }) : slide.title;
}

/** The object of the current slide whose text is being edited: its slide's path and its name. */
function editedPlace(): { path: string; name: string } | undefined {
	const { names, text } = objectSelection();
	const [name] = names;
	const path = slideSelection().current;
	return text === null || name === undefined || path === null ? undefined : { path, name };
}

/** Leaves out the text box that was edited at `path` if it is empty. Drawing one and typing nothing is no change to undo. */
function dropEmptyTextBox(pack: OfficePackage, { path, name }: { path: string; name: string }) {
	const left = withoutEmptyTextBox(pack, path, name);
	if (left === pack) return;
	const start = past().at(-1)?.before.pack;
	const cameToNothing = start !== undefined && isSameContent(start, left);
	if (cameToNothing) dropLastStep();
	setDocumentPackage(cameToNothing ? start : left);
}

/** Changes which objects are selected or edited, and which slides when `slides` is given. A text box left empty goes as its editing ends. */
function changeSelection(objects: ObjectSelection, slides = slideSelection()): void {
	const [before, pack] = [editedPlace(), documentPackage()];
	batch(() => {
		setSlideSelection(slides);
		setObjectSelection(objects);
		endModes();
		setNotesSelection(null);
		const after = editedPlace();
		const isStillEdited = before?.path === after?.path && before?.name === after?.name;
		if (before === undefined || pack === null || isStillEdited) return;
		dropEmptyTextBox(pack, before);
	});
}

/** Changes which slides are selected, which leaves no object selected. */
function showSlides(selection: SlideSelection): void {
	changeSelection(NO_OBJECTS, selection);
}

/** Selects the slides at `paths` and no other, and makes the first of them the current one. */
function selectOnly(...paths: readonly string[]): void {
	const [first = null] = paths;
	showSlides({ selected: new Set(paths), current: first, anchor: first });
}

function selectRange(path: string): void {
	const paths = slides().map((slide) => slide.path);
	const { anchor } = slideSelection();
	const from = anchor === null ? -1 : paths.indexOf(anchor);
	const ends = [from === -1 ? paths.indexOf(path) : from, paths.indexOf(path)];
	const selected = new Set(paths.slice(Math.min(...ends), Math.max(...ends) + 1));
	showSlides({ selected, current: path, anchor });
}

/** Adds a slide to the selection or removes it; the only selected slide stays. */
function toggleSlide(path: string): void {
	const { selected } = slideSelection();
	if (!selected.has(path)) {
		showSlides({ selected: new Set([...selected, path]), current: path, anchor: path });
		return;
	}
	const left = slides()
		.map((slide) => slide.path)
		.filter((each) => each !== path && selected.has(each));
	const last = left.at(-1);
	if (last !== undefined) {
		showSlides({ selected: new Set(left), current: last, anchor: path });
	}
}

/** Selects the slide at `position`, from 1, as a click on its thumbnail does. Throws when there is none. */
export function selectSlide(position: number, mode: SelectMode): void {
	const slide = slides()[position - 1];
	if (slide === undefined) throw new Error(t("problem.no-slide", { number: position }));
	batch(() => {
		setSelectionPane("slides");
		if (mode === "range") selectRange(slide.path);
		else if (mode === "toggle") toggleSlide(slide.path);
		else selectOnly(slide.path);
	});
}

/** Selects every slide; the current one stays. */
export function selectAllSlides(): void {
	const selected = new Set(slides().map((slide) => slide.path));
	batch(() => {
		setSelectionPane("slides");
		showSlides({ ...slideSelection(), selected });
	});
}

/** Selects the slide `steps` after the current one alone, or before it for a negative number. Past the ends it does nothing. */
export function stepSlide(steps: number): void {
	const position = currentPosition();
	const slide = position === null ? undefined : slides()[position - 1 + steps];
	if (slide !== undefined) selectOnly(slide.path);
}

/** Changes what is selected on the current slide. */
export function selectOnSlide(selection: ObjectSelection): void {
	batch(() => {
		setSelectionPane("editor");
		changeSelection(selection);
	});
}

/** Selects nothing on the current slide, as a change of view does. */
export function leaveSlide(): void {
	batch(() => {
		setSelectionPane("slides");
		changeSelection(NO_OBJECTS);
	});
}

/** Edits the current slide's notes, with `text` selected, so that nothing on the slide is. */
export function selectInNotes(text: TextSelection): void {
	batch(() => {
		if (notesSelection() === null) changeSelection(NO_OBJECTS);
		setNotesSelection(text);
	});
}

/** Whether the presentation has changes that no save has written. */
export function hasUnsavedChanges(): boolean {
	return documentPackage() !== savedPackage();
}

/** Notes that the open presentation has changes that no save has written, as one brought back with them has. */
export function markUnsaved(): void {
	setSavedPackage(null);
}

/** Where a presentation that is opened comes from: a file of a size in bytes, where that is known, or nowhere for a new one. */
type Origin = { readonly fileSize: number | null } | undefined;

/** Makes the presentation in `pack` the open one, from a file or a new one, without unsaved changes and with its first slide current. Its date fields show the date now. Throws, leaving the open one as it was, when `pack` holds no presentation. */
export function openPresentation(name: string, given: OfficePackage, origin?: Origin): void {
	const pack = withDatesNow(given);
	const [first] = readPresentation(pack).slides;
	const opensIn = savedView(pack);
	batch(() => {
		// The object being edited is the open presentation's, not one of the new one's.
		setObjectSelection(NO_OBJECTS);
		endModes();
		setUngrouped([]);
		setCollapsedSections(new Set<string>());
		setCollapsedSlides(new Set<string>());
		clearHistory();
		setPresentationNumber((number) => number + 1);
		setDocumentName(name);
		setDocumentPackage(pack);
		setSavedPackage(pack);
		setHasFile(origin !== undefined);
		setFileSize(origin?.fileSize ?? null);
		setView(opensIn);
		resetZooms();
		setSelectionPane("slides");
		selectOnly(...(first === undefined ? [] : [first.path]));
	});
}

/** Closes the presentation, leaving nothing open and no problem showing. */
export function closePresentation(): void {
	batch(() => {
		setObjectSelection(NO_OBJECTS);
		endModes();
		setUngrouped([]);
		setCollapsedSections(new Set<string>());
		setCollapsedSlides(new Set<string>());
		clearHistory();
		setDocumentName("");
		setDocumentPackage(null);
		setSavedPackage(null);
		setHasFile(false);
		setFileSize(null);
		setView("normal");
		resetZooms();
		setSelectionPane("slides");
		showSlides(NO_SLIDES);
		setProblem(null);
	});
}

/** What is selected now. */
export function placeNow(): Place {
	return {
		slides: slideSelection(),
		objects: objectSelection(),
		notes: notesSelection(),
		pane: selectionPane(),
		view: view(),
		ungrouped: ungrouped(),
	};
}

/** Changes the open presentation to `pack`, as part of the running command's step of the undo history. */
function setChanged(pack: OfficePackage): void {
	const now = documentPackage();
	if (now !== null) recordChange({ pack: now, place: placeNow() });
	setDocumentPackage(pack);
}

/** The package as the type of file that the presentation goes on as, which Save As may have changed since. */
function asCurrentType(pack: OfficePackage): OfficePackage {
	const [now, main] = [documentPackage(), mainPart(pack)];
	const type = contentTypeOf(now ?? pack, main);
	return contentTypeOf(pack, main) === type ? pack : withContentType(pack, main, type);
}

/** Brings back the presentation of a moment, and what was selected then. Another view than the one it was selected in shows its slide alone. */
export function restoreMoment({ pack, place }: Moment): void {
	const isSameView = place.view === view();
	batch(() => {
		// A change made while a picture is cropped, or points are edited, is taken back without ending that.
		if (place.objects !== objectSelection()) endModes();
		setDocumentPackage(asCurrentType(pack));
		setUngrouped(place.ungrouped);
		setSlideSelection(place.slides);
		setObjectSelection(isSameView ? place.objects : NO_OBJECTS);
		setNotesSelection(isSameView ? place.notes : null);
		setSelectionPane(isSameView ? place.pane : "slides");
	});
}

/** The presentation as this person and others made it together. */
export interface SharedPresentation {
	readonly name: string;
	readonly pack: OfficePackage;
	readonly hasFile: boolean;
	readonly fileSize: number | null;
	readonly hasUnsavedChanges: boolean;
}

/** Shows the open presentation with what others changed in it, which is no step of the undo history, and `place` selected. */
export function showShared(shared: SharedPresentation, place: Place): void {
	const before = documentPackage();
	batch(() => {
		if (before !== null) noteOthersChange(before);
		setDocumentName(shared.name);
		setDocumentPackage(shared.pack);
		setSavedPackage(shared.hasUnsavedChanges ? null : shared.pack);
		setHasFile(shared.hasFile);
		setFileSize(shared.fileSize);
		setSlideSelection(place.slides);
		setObjectSelection(place.objects);
		setNotesSelection(place.notes);
		setSelectionPane(place.pane);
		if (place.objects.names.size === 0) endModes();
		setOthersChanges((count) => count + 1);
	});
}

/** Changes the open presentation to `pack`, with the slides at `paths` selected and the first of them current. */
export function changePresentation(pack: OfficePackage, paths: readonly string[]): void {
	readPresentation(pack);
	batch(() => {
		setChanged(pack);
		selectOnly(...paths);
	});
}

/** Changes the presentation to `pack`, which holds the same slides. What is selected stays. */
export function changeSlides(pack: OfficePackage): void {
	readPresentation(pack);
	batch(() => setChanged(pack));
}

/** Adds to the presentation what a view needs to show it, which is no change of the person's to save. What is selected stays. */
export function completePresentation(pack: OfficePackage): void {
	readPresentation(pack);
	batch(() => {
		if (!hasUnsavedChanges()) setSavedPackage(pack);
		setDocumentPackage(pack);
	});
}

/** Changes the presentation to `pack`, and what is selected on the current slide to `selection`. */
export function changeSlide(pack: OfficePackage, selection: ObjectSelection): void {
	readPresentation(pack);
	batch(() => {
		setChanged(pack);
		selectOnSlide(selection);
	});
}

/** Notes that `pack` was saved as `name`, in a file of `size` bytes: the presentation goes on as that file, without unsaved changes. */
export function markSaved(name: string, pack: OfficePackage, size: number): void {
	batch(() => {
		setDocumentName(name);
		setDocumentPackage(pack);
		setSavedPackage(pack);
		setHasFile(true);
		setFileSize(size);
	});
}

/** The file the presentation goes on as, and what it held when it was last saved. */
interface SaveRecord {
	readonly file: {
		readonly name: string;
		readonly isKept: boolean;
		readonly size: number | null;
	};
	readonly current: OfficePackage | null;
	readonly saved: OfficePackage | null;
}

/** What a save is about to replace, for `takeBackSave`. */
export function saveRecord(): SaveRecord {
	return {
		file: { name: documentName(), isKept: hasFile(), size: fileSize() },
		current: documentPackage(),
		saved: savedPackage(),
	};
}

/** Takes back the save made since `before`, whose file was never written. Changes made since then stay. */
export function takeBackSave(before: SaveRecord): void {
	batch(() => {
		if (!hasUnsavedChanges()) setDocumentPackage(before.current);
		setDocumentName(before.file.name);
		setSavedPackage(before.saved);
		setHasFile(before.file.isKept);
		setFileSize(before.file.size);
	});
}
