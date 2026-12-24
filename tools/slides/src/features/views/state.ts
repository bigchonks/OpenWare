import type { SlidesWindowPart } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag } from "../../model/arguments.ts";
import { withNotesPage } from "../../model/change-notes.ts";
import { forgetChosenShape } from "../../model/chosen-shape.ts";
import type { Command, Commands } from "../../model/command.ts";
import {
	completePresentation,
	currentPosition,
	currentSlide,
	documentPackage,
	leaveSlide,
	selectSlide,
	slides,
} from "../../model/document.ts";
import { taskPane } from "../../model/task-pane.ts";
import { notesShown, setView, type View, view } from "../../model/view.ts";
import { waitsIn } from "./logic/waits-in.ts";

/** Whether Reading View has gone past the last slide, to the screen that ends the show. */
const [isAtEnd, setIsAtEnd] = createSignal(false);

export { isAtEnd };

/** Switches to a view, where nothing on the slide is selected yet. */
function switchTo(next: View): void {
	if (view() === next) return;
	batch(() => {
		leaveSlide();
		forgetChosenShape();
		setIsAtEnd(false);
		setView(next);
	});
}

/** Gives the current slide the notes page that Notes Page view shows, where it has none yet. */
export function showNotesPage(): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (view() !== "notes-page" || pack === null || slide === undefined) return;
	if (slide.notesPage === null) completePresentation(withNotesPage(pack, slide.path).pack);
}

/** Whether a command has no use in the view that shows now. */
export function waitsForView(command: string): boolean {
	return waitsIn(view(), command);
}

/** The parts of the window between the toolbars and the status bar in each view, besides the notes pane and a task pane. */
const WORKSPACE_PARTS: Readonly<Record<View, readonly SlidesWindowPart[]>> = {
	normal: ["thumbnails", "slide-editor"],
	outline: ["outline", "slide-editor"],
	"slide-sorter": ["slide-sorter"],
	"notes-page": ["slide-editor"],
	reading: ["reading-view"],
};

/** Whether the notes pane shows below the slide editor. */
export function hasNotesPane(): boolean {
	return notesShown() && (view() === "normal" || view() === "outline");
}

/** Whether the open task pane shows: Reading View has the workspace to itself. */
export function hasTaskPane(): boolean {
	return taskPane() !== null && view() !== "reading";
}

/** The parts of the window that show now, from the top down. */
export function shownParts(): SlidesWindowPart[] {
	return [
		"menu-bar",
		"toolbar-row",
		...WORKSPACE_PARTS[view()],
		...(hasNotesPane() ? (["notes"] as const) : []),
		...(hasTaskPane() ? (["task-pane"] as const) : []),
		"status-bar",
	];
}

/** Goes to the next slide of the show, then to its end screen, and from there back to Normal view. */
function readOn(): void {
	const position = currentPosition() ?? 0;
	const next = slides().findIndex((slide, index) => index >= position && !slide.hidden);
	if (isAtEnd()) switchTo("normal");
	else if (next === -1) setIsAtEnd(true);
	else selectSlide(next + 1, "single");
}

/** Goes back from the end screen to the last slide, or to the slide of the show before. At the first one it does nothing. */
function readBack(): void {
	const position = currentPosition() ?? 1;
	const previous = slides().findLastIndex((slide, index) => index < position - 1 && !slide.hidden);
	if (isAtEnd()) setIsAtEnd(false);
	else if (previous !== -1) selectSlide(previous + 1, "single");
}

/** A command that moves through the show that Reading View plays. */
function inReading(run: () => void): Command {
	return { run, disabled: () => view() !== "reading" };
}

const reading: Command = {
	run(args) {
		const isOn = optionalFlag(args, "on") ?? true;
		if (isOn) switchTo("reading");
		else if (view() === "reading") switchTo("normal");
	},
	disabled: () => currentSlide() === undefined && view() !== "reading",
};

/** The moves through the show that Reading View plays. */
export const readingMoves = { next: inReading(readOn), previous: inReading(readBack) };

export const commands: Commands = {
	"view.normal": { run: () => switchTo("normal") },
	"view.outline": { run: () => switchTo("outline") },
	"view.slide-sorter": { run: () => switchTo("slide-sorter") },
	"view.notes-page": { run: () => switchTo("notes-page") },
	"view.reading": reading,
};
