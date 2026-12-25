import type { SlidesWindowPart } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { optionalFlag } from "../../model/arguments.ts";
import { withNotesPage } from "../../model/change-notes.ts";
import type { Command, Commands } from "../../model/command.ts";
import {
	completePresentation,
	currentPosition,
	currentSlide,
	documentPackage,
	selectSlide,
	slides,
} from "../../model/document.ts";
import { switchView } from "../../model/switch-view.ts";
import { taskPane } from "../../model/task-pane.ts";
import { notesShown, type View, view } from "../../model/view.ts";
import { waitsIn } from "./logic/waits-in.ts";

/** Whether Reading View has gone past the last slide, to the screen that ends the show. */
const [isAtEnd, setIsAtEnd] = createSignal(false);

export { isAtEnd };

/** Starts Reading View at the current slide. */
function startReading(): void {
	if (view() === "reading") return;
	batch(() => {
		setIsAtEnd(false);
		switchView("reading");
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
	"slide-master": ["thumbnails", "slide-editor"],
};

/** Whether the notes pane shows below the slide editor. */
export function hasNotesPane(): boolean {
	return notesShown() && (view() === "normal" || view() === "outline");
}

/** Whether the open task pane shows: Reading View has the workspace to itself, and Slide Master view has no slide to format. */
export function hasTaskPane(): boolean {
	return taskPane() !== null && !["reading", "slide-master"].includes(view());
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
	if (isAtEnd()) switchView("normal");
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
		if (isOn) startReading();
		else if (view() === "reading") switchView("normal");
	},
	disabled: () => currentSlide() === undefined && view() !== "reading",
};

/** The moves through the show that Reading View plays. */
export const readingMoves = { next: inReading(readOn), previous: inReading(readBack) };

export const commands: Commands = {
	"view.normal": { run: () => switchView("normal") },
	"view.outline": { run: () => switchView("outline") },
	"view.slide-sorter": { run: () => switchView("slide-sorter") },
	"view.notes-page": { run: () => switchView("notes-page") },
	"view.reading": reading,
};
