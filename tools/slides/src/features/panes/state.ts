import type { SlidesPaneSizes, SlidesWindowPart } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import { givenChoice, numberFrom, optionalFlag } from "../../model/arguments.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { isUprightPhone } from "../../model/phone-layout.ts";
import { setThumbnailsShown, thumbnailsShown, view } from "../../model/view.ts";
import { hasTaskPane, mainPart, shownParts } from "../../model/window-parts.ts";
import { partAfter } from "./logic/part-after.ts";

/** The panes that a divider sizes: the thumbnail pane, whose width the Outline shares, and the notes pane. */
const SIZED_PANES = ["thumbnails", "notes"] as const;

export type SizedPane = (typeof SIZED_PANES)[number];

/** The room that the window leaves for the workspace, in pixels. */
interface Room {
	readonly width: number;
	readonly height: number;
	/** The width of the whole window, which a dialog beside the workspace takes nothing from. */
	readonly windowWidth: number;
}

/** The room in a window of common size, for a session without its interface. */
const USUAL_ROOM: Room = { width: 1280, height: 560, windowWidth: 1280 };

/** The room that the workspace measures. */
const [room, setRoom] = createSignal(USUAL_ROOM);

export { setRoom };

/** The sizes that a person gave the panes, in pixels. One without follows the window. */
const [chosenSizes, setChosenSizes] = createSignal<Partial<Record<SizedPane, number>>>({});

/** The part that had the focus last, which may have been hidden since. */
const [lastFocused, setLastFocused] = createSignal<SlidesWindowPart>("slide-editor");

/** The smallest a pane can be made, in pixels, and the largest share of the workspace it can take. */
const LIMITS: Readonly<Record<SizedPane, { least: number; share: number }>> = {
	thumbnails: { least: 96, share: 0.5 },
	notes: { least: 48, share: 0.75 },
};

/** The width of the task pane beside the slide editor, as workspace.css sets it, and the window width below which it lies under it. */
const TASK_PANE_WIDTH = 320;
const NARROW_WINDOW = 1024;

const NOTES_HEIGHT = 112;

function clamp(value: number, { least, most }: { least: number; most: number }): number {
	return Math.min(most, Math.max(least, value));
}

/** The size a pane has until a person sizes it. */
function defaultSize(pane: SizedPane): number {
	if (pane === "notes") return NOTES_HEIGHT;
	return clamp(Math.round(room().windowWidth * 0.18), { least: 128, most: 240 });
}

/** The sizes that a pane can be given in the window as it is now, in pixels. */
export function sizeRange(pane: SizedPane): { least: number; most: number } {
	const { least, share } = LIMITS[pane];
	const whole = pane === "notes" ? room().height : room().width;
	return { least, most: Math.max(least, Math.floor(whole * share)) };
}

/** A pane's width or height while it shows, in pixels. */
export function paneSize(pane: SizedPane): number {
	return clamp(chosenSizes()[pane] ?? defaultSize(pane), sizeRange(pane));
}

/** The width that the slide editor has beside the panes that show. */
function editorWidth(shown: readonly SlidesWindowPart[]): number {
	const hasPane = shown.includes("thumbnails") || shown.includes("outline");
	const hasSidePane = hasPane && !isUprightPhone();
	const isBesideTask = hasTaskPane() && room().windowWidth >= NARROW_WINDOW;
	const taken = (hasSidePane ? paneSize("thumbnails") : 0) + (isBesideTask ? TASK_PANE_WIDTH : 0);
	return Math.max(0, room().width - taken);
}

/** The sizes of the panes as the window lays them out, each 0 while its pane does not show. */
export function paneSizes(): SlidesPaneSizes {
	const shown = shownParts();
	return {
		thumbnails: shown.includes("thumbnails") ? paneSize("thumbnails") : 0,
		editor: shown.includes("slide-editor") ? editorWidth(shown) : 0,
		notes: shown.includes("notes") ? paneSize("notes") : 0,
	};
}

/** The part of the window that has the focus: the view's main part once the one that had it is hidden. */
export function focusedPart(): SlidesWindowPart {
	return shownParts().includes(lastFocused()) ? lastFocused() : mainPart();
}

/** Notes the part of the window that the focus went to by a click or a key. */
export function noteFocused(part: SlidesWindowPart): void {
	setLastFocused(part);
}

function moveFocus(direction: 1 | -1): void {
	setLastFocused(partAfter(focusedPart(), shownParts(), direction));
}

function setPaneSize(args: Arguments): void {
	const pane = givenChoice(args, "pane", SIZED_PANES);
	const size = numberFrom(args, "size", sizeRange(pane));
	setChosenSizes((sizes) => ({ ...sizes, [pane]: size }));
}

/** Lays the window out as a new session does. */
export function resetPanes(): void {
	batch(() => {
		setThumbnailsShown(true);
		setChosenSizes({});
		setLastFocused("slide-editor");
	});
}

export const commands: Commands = {
	"view.thumbnails": {
		run: (args) => setThumbnailsShown(optionalFlag(args, "on") ?? !thumbnailsShown()),
		disabled: () => view() !== "normal",
	},
	"view.next-pane": { run: () => moveFocus(1) },
	"view.previous-pane": { run: () => moveFocus(-1) },
	"view.pane-size": { run: setPaneSize },
	"view.reset-panes": { run: () => setChosenSizes({}) },
};
