import type { SlidesWindowPart } from "@openware/tool-sdk/headless";
import { createEffect, on } from "solid-js";
import { listen } from "../../../model/listen.ts";
import { shownParts } from "../../../model/window-parts.ts";
import { focusedPart, noteFocused } from "../state.ts";

/** Selects the element of each part of the window, among the parts that show together. */
const ELEMENTS: Readonly<Record<SlidesWindowPart, string>> = {
	"menu-bar": ".slides-frame__menus",
	"toolbar-row": ".slides-frame__toolbars",
	thumbnails: ".slides-workspace .slide-list",
	outline: ".outline",
	"slide-editor": ".slides-workspace .page-region",
	notes: ".notes-text",
	"slide-sorter": ".slides-workspace .slide-list",
	"reading-view": ".reading-view",
	"task-pane": ".task-pane",
	"status-bar": ".status-bar",
};

/** The text being edited in the slide editor or the Outline, or the notes in their pane. */
const EDITED = ".slide-editor [contenteditable], .outline [data-edited], .notes-text__pane";

/** What a person can use of a part that does not take the focus itself. The Outline starts at the current slide. */
const CURRENT = "[aria-current='true']";
const CONTROL = "button:not(:disabled), input:not(:disabled)";

/** What takes the focus as it moves to a part: the text being edited there, the part itself, which may pass it on, or its first control. */
function focusTarget(part: HTMLElement): HTMLElement | null {
	const edited = part.querySelector<HTMLElement>(EDITED);
	if (edited !== null) return edited;
	if (part.hasAttribute("tabindex")) return part;
	const controls = [...part.querySelectorAll<HTMLElement>(CONTROL)];
	return (
		part.querySelector<HTMLElement>(CURRENT) ??
		// The Menu button shows on a phone alone, and Select Several on a touch screen.
		controls.find((control) => control.checkVisibility()) ??
		null
	);
}

/** Puts the focus in a part of the window, unless it is there. */
function focusPart(name: SlidesWindowPart): void {
	const part = document.querySelector<HTMLElement>(ELEMENTS[name]);
	if (part === null || part.contains(document.activeElement)) return;
	focusTarget(part)?.focus({ preventScroll: true });
}

/** Moves the focus to the part of the window that the session gives it, and tells the session where a person moves it. */
export function PaneFocus() {
	listen(
		() => document,
		"focusin",
		({ target }) => {
			if (!(target instanceof Element)) return;
			const part = shownParts().find((name) => target.closest(ELEMENTS[name]) !== null);
			if (part !== undefined) noteFocused(part);
		},
	);
	createEffect(on(focusedPart, focusPart, { defer: true }));
	return null;
}
