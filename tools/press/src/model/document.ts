import { batch, createSignal } from "solid-js";
import { withHeaderAt } from "./blank-headers.ts";
import { withoutEmptied } from "./bookmarks.ts";
import { carrySelection } from "./carry-selection.ts";
import { withDropCapsJoined } from "./drop-cap.ts";
import { startEditingTime } from "./editing-time.ts";
import { carryFolds, openFolds } from "./folding.ts";
import { savedHiddenSpelling, setIsSpellingHidden } from "./hidden-spelling.ts";
import { mergePackages } from "./merge-packages.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { isInBody } from "./places.ts";
import { cursorAt, cursorPlace, isEmpty, type Selection } from "./selection.ts";
import { savedStyleOptions, setStyleOptions } from "./style-options.ts";
import { isTracking, savedTracking, setIsTracking } from "./tracking.ts";
import { isReading, savedView, showView } from "./view.ts";
import type { XmlElement } from "./xml.ts";
import { openZoom } from "./zoom.ts";

/** The types a document is saved as. */
export type DocumentFormat = "docx" | "dotx" | "txt" | "md";

/** How the document is worked on: Editing changes it, Reviewing records every change too, and Viewing changes nothing. */
export type EditingMode = "Editing" | "Reviewing" | "Viewing";

/** A change as Undo and Redo go back and forth over it: the document on its other side. */
interface Step {
	/** What the Undo list calls it. */
	readonly name: string;
	readonly pack: OfficePackage;
	readonly selection: Selection;
	/** Makes the same change again on what is selected now. */
	repeat(): void;
	/**
	 * The document that the step goes from, where other people have changed that since. Left out, it
	 * goes from the open one, or from the one that the step after it goes to.
	 */
	readonly from?: OfficePackage;
}

/** A change to the document and what is selected after it. */
export interface Edit {
	readonly name: string;
	readonly pack: OfficePackage;
	readonly selection: Selection;
	/** Whether it goes on with the change before it, as each letter of a typed word does. */
	readonly joins?: boolean;
	/** Makes the same change again on what is selected then, with all that it goes on with. */
	repeat(): void;
}

/** The most changes Undo keeps. */
const MOST_STEPS = 1000;

const START = cursorAt({ in: null, paragraph: 1, offset: 0 });

const [name, setName] = createSignal("");
const [format, setFormat] = createSignal<DocumentFormat | null>(null);
const [pack, setPack] = createSignal<OfficePackage | null>(null);
const [savedPack, setSavedPack] = createSignal<OfficePackage | null>(null);
/** The bytes of the file last opened or saved, or null where there is none or it is not known. */
const [fileSize, setFileSize] = createSignal<number | null>(null);
const [selection, setSelection] = createSignal<Selection>(START);
/** The place, from 0, of the page that a header or footer is edited on, or null for the first page that shows it. */
const [headerPage, setHeaderPage] = createSignal<number | null>(null);
/** Whether the body is hidden while a header or footer is edited, until that is closed. */
const [hidesBody, setHidesBody] = createSignal(false);
/** What was selected in the body last, which closing a header goes back to. */
const [bodySelection, setBodySelection] = createSignal<Selection>(START);
/** What the last change left selected, which stays so until the cursor moves. */
const [changedAt, setChangedAt] = createSignal<Selection | null>(null);
const [undoSteps, setUndoSteps] = createSignal<readonly Step[]>([]);
const [redoSteps, setRedoSteps] = createSignal<readonly Step[]>([]);
const [isViewing, setIsViewing] = createSignal(false);
/** The w:rPr that a command chose at the cursor for what is typed next, or null for that of the text beside it. */
const [typingFormat, setTypingFormat] = createSignal<XmlElement | null>(null);
/** How many documents have been opened, each of which the interface shows from its start. */
const [openings, setOpenings] = createSignal(0);
const [problem, setProblem] = createSignal<string | null>(null);

export {
	bodySelection,
	fileSize,
	format as documentFormat,
	headerPage,
	hidesBody,
	name as documentName,
	openings,
	problem,
	savedPack as savedPackage,
	selection,
	setHeaderPage,
	setHidesBody,
	setProblem,
	setTypingFormat,
	typingFormat,
};

/** The document that is open, with the header or footer that the cursor is in even where the file has none of it yet. Throws before one is. */
export function currentDocument(): OpenDocument {
	const open = pack();
	if (open === null) throw new Error("No document is open");
	const selected = selection();
	return withHeaderAt(openDocument(open), cursorPlace(selected)?.in ?? null);
}

export function mode(): EditingMode {
	if (isViewing()) return "Viewing";
	return isTracking() ? "Reviewing" : "Editing";
}

/** Has the document worked on in another way. Viewing leaves it as it was whether changes are tracked. */
export function setMode(next: EditingMode): void {
	batch(() => {
		setIsViewing(next === "Viewing");
		if (next !== "Viewing") setIsTracking(next === "Reviewing");
	});
}

/** Whether nothing may change the document: while Viewing and in Read Mode. */
export function isReadOnly(): boolean {
	return isViewing() || isReading();
}

/** Whether something is selected, more than a place in the text. */
export function hasSelection(): boolean {
	const selected = selection();
	return selected.kind !== "text" || !isEmpty(selected);
}

/** The change made last, or undefined before the first. */
let lastEdit: Edit | undefined;

/** Whether a change is the last one, with the cursor still where it left it. */
export function isJustAfter(edit: Edit): boolean {
	return lastEdit === edit && isJustChanged();
}

/** Whether the cursor is still where the last change left it. */
export function isJustChanged(): boolean {
	return selection() === changedAt();
}

export function hasUnsavedChanges(): boolean {
	return pack() !== savedPack();
}

/** Shows a changed package, its headings staying collapsed. */
function showPackage(next: OfficePackage | null): void {
	const before = pack();
	if (before !== null && next !== null) carryFolds(openDocument(before), openDocument(next));
	setPack(next);
}

/** Opens a package in place of the document, as the file `file` of `size` bytes or as one never saved. */
export function openPackage(
	file: string,
	type: DocumentFormat | null,
	written: OfficePackage,
	size: number | null = null,
): void {
	const { main } = openDocument(written);
	const opened = withDropCapsJoined(written, main);
	startEditingTime(opened);
	batch(() => {
		showView(savedView(opened, main));
		openZoom(opened, main);
		setStyleOptions(savedStyleOptions(opened, main));
		setIsSpellingHidden(savedHiddenSpelling(opened, main));
		setName(file);
		setFormat(type);
		setPack(opened);
		openFolds(openDocument(opened));
		setSavedPack(opened);
		setFileSize(size);
		select(START);
		setUndoSteps([]);
		setRedoSteps([]);
		setMode(savedTracking(opened, main) ? "Reviewing" : "Editing");
		setOpenings(openings() + 1);
	});
}

/** Notes that the document as it is now was saved as the file `file` of `size` bytes. */
export function markSaved(
	file: string,
	type: DocumentFormat,
	written: OfficePackage,
	size: number,
): void {
	const saved = withDropCapsJoined(written, openDocument(written).main);
	batch(() => {
		setName(file);
		setFormat(type);
		showPackage(saved);
		setSavedPack(saved);
		setFileSize(size);
	});
}

/** Notes that the document as it was opened holds changes that no file has. */
export function markUnsaved(): void {
	setSavedPack(null);
}

/** Selects something else; what comes next is then a change of its own. */
export function select(next: Selection): void {
	const place = cursorPlace(next);
	batch(() => {
		if (place !== undefined && isInBody(place.in)) {
			setBodySelection(next);
			setHeaderPage(null);
			setHidesBody(false);
		}
		setSelection(next);
		setTypingFormat(null);
	});
}

/** The step over a change that goes back to the document as it is now. */
function stepBack({ name, repeat }: Pick<Step, "name" | "repeat">): Step | undefined {
	const open = pack();
	return open === null ? undefined : { name, repeat, pack: open, selection: selection() };
}

/** Steps the last of which goes from `from`, whatever the document is changed to from now on. */
function goingFrom(steps: readonly Step[], from: OfficePackage): readonly Step[] {
	const last = steps.at(-1);
	if (last === undefined || last.from !== undefined) return steps;
	return [...steps.slice(0, -1), { ...last, from }];
}

/** A step as it goes from the document that is open, leaving in what other people changed since it was made. */
function rebasedStep(step: Step): Step {
	const { from, ...own } = step;
	const open = pack();
	if (from === undefined || open === null) return step;
	const merged = mergePackages(from, step.pack, open);
	const [before, after] = [openDocument(step.pack), openDocument(merged)];
	return { ...own, pack: merged, selection: carrySelection(before, after, step.selection) };
}

/** Changes the document. A bookmark goes with the last of its text. */
export function applyEdit(edit: Edit): void {
	const step = stepBack(edit);
	if (step === undefined) return;
	const changed = withoutEmptied(openDocument(step.pack), edit.pack);
	lastEdit = edit;
	const last = undoSteps().at(-1);
	const joined = edit.joins === true && last?.name === edit.name ? rebasedStep(last) : undefined;
	const steps =
		joined === undefined
			? [...undoSteps(), step].slice(-MOST_STEPS)
			: [...undoSteps().slice(0, -1), { ...joined, repeat: edit.repeat }];
	batch(() => {
		setUndoSteps(steps);
		setRedoSteps([]);
		showPackage(changed);
		select(edit.selection);
		setChangedAt(edit.selection);
	});
}

/** How far the document has been changed, to go back to or to join the changes since then. */
function changesNow() {
	return { pack: pack(), selection: selection(), undo: undoSteps(), redo: redoSteps() };
}

type Changes = ReturnType<typeof changesNow>;

/** Goes back to an earlier state of the document, as if nothing had changed since. */
function takeBack(before: Changes): void {
	batch(() => {
		setUndoSteps(before.undo);
		setRedoSteps(before.redo);
		showPackage(before.pack);
		select(before.selection);
	});
}

/** Makes the changes since an earlier state of the document one step of Undo, by the name of the first. */
function joinSince({ undo }: Changes): void {
	const last = undo.at(-1);
	const steps = undoSteps();
	const start = last === undefined ? 0 : steps.indexOf(last) + 1;
	const joined = steps.slice(start);
	const [first] = joined;
	if (first === undefined || joined.length === 1) return;
	const repeat = () => {
		const before = changesNow();
		for (const step of joined) step.repeat();
		joinSince(before);
	};
	setUndoSteps([...steps.slice(0, start), { ...first, repeat }]);
}

/** Makes several changes as one step of Undo, or none of them where one meets a problem. */
async function joinChanges(change: () => Promise<void>): Promise<void> {
	const before = changesNow();
	try {
		await change();
	} catch (error) {
		takeBack(before);
		throw error;
	}
	joinSince(before);
}

/** The changes under way that are each to be one step. */
const changing = new Set<Promise<void>>();

/** Makes several changes as one step of Undo, or none of them where one meets a problem. */
export async function asOneStep(change: () => Promise<void>): Promise<void> {
	const own = joinChanges(change);
	changing.add(own);
	try {
		await own;
	} finally {
		changing.delete(own);
	}
}

/** Whether changes that are to be one step are under way, which nobody else's may come between. */
export function isChanging(): boolean {
	return changing.size > 0;
}

/** Waits for the changes under way that are to be one step, whether they are made or not. */
export async function changesMade(): Promise<void> {
	await Promise.allSettled(changing);
}

/** The document as it is once other people changed it, in the file and under the name it has then. */
export interface SharedDocument {
	readonly name: string;
	readonly format: DocumentFormat | null;
	readonly hasUnsavedChanges: boolean;
	readonly size: number | null;
	readonly pack: OfficePackage;
}

/** Shows the document as other people changed it. What is selected stays so, and Undo goes on taking back the user's own changes alone. */
export function takeInChanges(shared: SharedDocument): void {
	const open = pack();
	if (open === null) return;
	const [before, after] = [currentDocument(), openDocument(shared.pack)];
	const carry = (selected: Selection) => carrySelection(before, after, selected);
	const [selected, inBody] = [carry(selection()), carry(bodySelection())];
	batch(() => {
		if (isJustChanged()) setChangedAt(selected);
		setUndoSteps(goingFrom(undoSteps(), open));
		setRedoSteps(goingFrom(redoSteps(), open));
		setName(shared.name);
		setFormat(shared.format);
		setFileSize(shared.size);
		showPackage(shared.pack);
		setSavedPack(shared.hasUnsavedChanges ? null : shared.pack);
		setSelection(selected);
		setBodySelection(inBody);
	});
}

/** Puts a package in place of the document's in which only what its fields read is new. That is no change of the user's: there is nothing to undo or to save. */
export function refreshPackage(refreshed: OfficePackage, selected: Selection): void {
	batch(() => {
		if (!hasUnsavedChanges()) setSavedPack(refreshed);
		showPackage(refreshed);
		if (isJustChanged()) setChangedAt(selected);
		setSelection(selected);
	});
}

/** The names of the changes Undo can take back, the newest first. */
export function undoNames(): string[] {
	return undoSteps()
		.map((step) => step.name)
		.reverse();
}

/** The names of the changes Redo can bring back, the next one first. */
export function redoNames(): string[] {
	return redoSteps()
		.map((step) => step.name)
		.reverse();
}

/** Moves the last step of one list to the other, and shows the document it kept. */
function travel(
	from: { steps: readonly Step[]; set: (steps: readonly Step[]) => void },
	to: { steps: readonly Step[]; set: (steps: readonly Step[]) => void },
): void {
	const step = from.steps.at(-1);
	const back = step && stepBack(step);
	if (step === undefined || back === undefined) return;
	const rest = from.steps.slice(0, -1);
	const next = rebasedStep(step);
	batch(() => {
		from.set(next === step ? rest : goingFrom(rest, step.pack));
		to.set([...to.steps, back]);
		showPackage(next.pack);
		select(next.selection);
	});
}

/** Takes the last `count` changes back, the newest first. */
export function undo(count = 1): void {
	batch(() => {
		for (let taken = 0; taken < count; taken += 1) {
			travel({ steps: undoSteps(), set: setUndoSteps }, { steps: redoSteps(), set: setRedoSteps });
		}
	});
}

/** Brings back the change taken back last. */
export function redo(): void {
	travel({ steps: redoSteps(), set: setRedoSteps }, { steps: undoSteps(), set: setUndoSteps });
}

/** Makes the last change again on what is selected now. */
export function repeatLast(): void {
	undoSteps().at(-1)?.repeat();
}
