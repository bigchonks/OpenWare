import { createEffect, on } from "solid-js";
import { currentPosition, currentSlide } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import { editedText } from "../../../model/object-selection.ts";
import { isInOutline, setIsBesideOutline } from "../../../model/outline-cursor.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import type { CharacterRange } from "../../../shared/characters-in.ts";
import { rangeIn } from "../../../shared/range-in.ts";
import { showCursor } from "../../../shared/show-cursor.ts";
import { type EditedText, TextInput } from "../../../shared/ui/text-input.tsx";
import { demoteInOutline } from "../state.ts";

const TEXT = ".outline-text";

/** How far from a text's first or last line, in lines, the text cursor still counts as on it. */
const NEAR_LINE = 0.75;

/** The text that has the focus. */
function focusedText(region: HTMLElement | undefined): HTMLElement | undefined {
	const active = document.activeElement;
	const isText = active instanceof HTMLElement && active.matches(TEXT);
	return isText && region?.contains(active) ? active : undefined;
}

/** Selects characters of a text of the Outline, on its own slide. */
function selectIn(session: Session, text: HTMLElement, range: CharacterRange): void {
	const { start, end, isBackward = false } = range;
	const { slide, object } = text.dataset;
	if (Number(slide) !== currentPosition()) {
		runCommand(session, "slide.select", { slide: Number(slide) });
	}
	runCommand(session, "text.select", { object, start, end, backward: isBackward });
}

/** The number of characters of a text, its paragraphs joined by a line end. */
function lengthOf(text: HTMLElement): number {
	const lines = [...text.querySelectorAll("p")];
	return lines.reduce((total, line) => total + line.textContent.length + 1, -1);
}

/** Where the text cursor is drawn at an offset of a text. An empty line has no characters to tell it, and is itself the place. */
function placeOfCursor(text: HTMLElement, offset: number): DOMRect | undefined {
	const range = rangeIn(text, { start: offset, end: offset });
	const [drawn] = range.getClientRects();
	if (drawn !== undefined) return drawn;
	const { startContainer: node } = range;
	const holder = node instanceof Element ? node : node.parentElement;
	return holder?.getBoundingClientRect();
}

/** Whether the text cursor, at an offset, is on the first line of a text, or on the last one for a step of 1. */
function isOnEdgeLine(text: HTMLElement, offset: number, step: -1 | 1): boolean {
	const cursor = placeOfCursor(text, offset);
	if (cursor === undefined) return true;
	const { top, bottom } = text.getBoundingClientRect();
	const distance = step === 1 ? bottom - cursor.bottom : cursor.top - top;
	return distance < cursor.height * NEAR_LINE;
}

/** The way that an arrow key takes the text cursor out of a text, or undefined where it stays in it. */
function stepOut(event: KeyboardEvent, text: HTMLElement, offset: number): -1 | 1 | undefined {
	const isOther = event.shiftKey || event.ctrlKey || event.altKey || event.metaKey;
	if (isOther) return undefined;
	switch (event.key) {
		case "ArrowUp":
			return isOnEdgeLine(text, offset, -1) ? -1 : undefined;
		case "ArrowDown":
			return isOnEdgeLine(text, offset, 1) ? 1 : undefined;
		case "ArrowLeft":
			return offset === 0 ? -1 : undefined;
		case "ArrowRight":
			return offset === lengthOf(text) ? 1 : undefined;
		default:
			return undefined;
	}
}

/** Takes the text cursor to the text of the Outline before or after the one it is in. Gives whether there is one. */
function goBeyond(session: Session, text: HTMLElement, step: -1 | 1): boolean {
	const texts = [...(text.closest("ol")?.querySelectorAll<HTMLElement>(TEXT) ?? [])];
	const next = texts[texts.indexOf(text) + step];
	if (next === undefined) return false;
	const offset = step === 1 ? 0 : lengthOf(next);
	selectIn(session, next, { start: offset, end: offset });
	return true;
}

/** Ends the editing, with the focus on the button of the slide, from which Tab leaves the text. */
function leave(session: Session, text: HTMLElement): void {
	runCommand(session, "select.none");
	text.closest("li")?.querySelector("button")?.focus();
}

/** Promotes or demotes for Tab, or leaves the text for Escape. Gives whether the key is one of them. */
function pressCommand(session: Session, text: HTMLElement, event: KeyboardEvent): boolean {
	const isHeld = event.ctrlKey || event.altKey || event.metaKey;
	if (event.key === "Escape") leave(session, text);
	else if (event.key !== "Tab" || isHeld) return false;
	else if (event.shiftKey) runCommand(session, "paragraph.outline-promote");
	else demoteInOutline(session);
	return true;
}

/** Moves the text cursor on to the next text for an arrow key that takes it out of its own. Gives whether it does. */
function pressArrow(session: Session, text: HTMLElement, event: KeyboardEvent): boolean {
	const range = editedText();
	if (range === null || range.start !== range.end) return false;
	const step = stepOut(event, text, range.start);
	return step !== undefined && goBeyond(session, text, step);
}

/** Notes whether a click or the focus goes to the Outline or to the slide beside it. The menus and toolbars change nothing. */
function noteSide(region: HTMLElement | undefined, target: EventTarget | null): void {
	if (!(target instanceof Element)) return;
	if (region?.contains(target)) setIsBesideOutline(false);
	else if (target.closest(".slide-editor") !== null) setIsBesideOutline(true);
}

/** The text of the Outline that is being edited, whether or not it has the focus. */
function editedElement(region: HTMLElement | undefined): HTMLElement | undefined {
	return region?.querySelector<HTMLElement>("[data-edited]") ?? undefined;
}

/** What typing and keys do in the texts of the Outline that `region` gives. */
function editedTexts(session: Session, region: () => HTMLElement | undefined): EditedText {
	const focused = () => focusedText(region());
	return {
		element: focused,
		// The text that takes the focus is not the one edited until its characters are selected.
		selection: () => (focused() === editedElement(region()) ? editedText() : null),
		select: (range) => {
			const text = focused();
			if (text !== undefined) selectIn(session, text, range);
		},
		type: (text) => runCommand(session, "text.type", { text }),
		remove: (deletion) => runCommand(session, "text.delete", { ...deletion }),
		press: (event) => {
			const text = focused();
			if (text === undefined || event.isComposing) return;
			const isTaken = pressCommand(session, text, event) || pressArrow(session, text, event);
			if (isTaken) event.preventDefault();
		},
	};
}

/** Lets a person type in the texts of the Outline that `region` holds, each change running as a command, and move among them by keys. */
export function OutlineTyping(props: { session: Session; region: HTMLElement | undefined }) {
	const edited = editedTexts(props.session, () => props.region);
	const showSelection = () => {
		const range = editedText();
		if (range !== null && isInOutline()) showCursor(editedElement(props.region), range);
	};
	const note = ({ target }: Event) => noteSide(props.region, target);
	setIsBesideOutline(false);
	listen(() => document, "pointerdown", note);
	listen(() => document, "focusin", note);
	listen(() => props.region, "focusin", showSelection);
	// Follows the slide too, as each change draws its text again, which loses the browser's selection.
	createEffect(on([editedText, currentSlide, isInOutline], showSelection));
	return <TextInput region={props.region} edited={edited} />;
}
