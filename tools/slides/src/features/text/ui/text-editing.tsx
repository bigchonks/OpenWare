import { createEffect, on } from "solid-js";
import { currentSlide, type TextRange, type TextSelection } from "../../../model/document.ts";
import { listen } from "../../../model/listen.ts";
import { editedText } from "../../../model/object-selection.ts";
import { runCommand, type Session } from "../../../model/session.ts";
import { keyDeletion } from "../logic/key-deletion.ts";
import { keyMove } from "../logic/key-move.ts";
import { typedText } from "../logic/typed-text.ts";

type Place = readonly [node: Node, offset: number];

/** How many characters of an editable text come before a place in it, its paragraphs joined by "\n". */
function offsetOf(text: Element, [node, offset]: Place): number {
	let before = 0;
	for (const paragraph of text.querySelectorAll("p")) {
		const range = document.createRange();
		range.selectNodeContents(paragraph);
		const side = range.comparePoint(node, offset);
		if (side < 0) return before;
		if (side === 0) {
			range.setEnd(node, offset);
			return before + range.toString().length;
		}
		before += paragraph.textContent.length + 1;
	}
	return Math.max(0, before - 1);
}

function placeIn(paragraph: Element, offset: number): Place {
	const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
	let left = offset;
	for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
		const length = node.textContent?.length ?? 0;
		if (left <= length) return [node, left];
		left -= length;
	}
	return [paragraph, 0];
}

/** The place in an editable text after `offset` of its characters. */
function placeOf(text: Element, offset: number): Place {
	let left = offset;
	for (const paragraph of text.querySelectorAll("p")) {
		const { length } = paragraph.textContent;
		if (left <= length) return placeIn(paragraph, left);
		left -= length + 1;
	}
	return [text, text.childNodes.length];
}

/** The characters that a range of the page covers, or undefined when it is not in the editable text. */
function charactersIn(text: Element, range: AbstractRange | undefined): TextRange | undefined {
	if (range === undefined) return undefined;
	if (!text.contains(range.startContainer) || !text.contains(range.endContainer)) return undefined;
	return {
		start: offsetOf(text, [range.startContainer, range.startOffset]),
		end: offsetOf(text, [range.endContainer, range.endOffset]),
	};
}

/** Whether the browser's text cursor is at the start of what is selected. */
function isBackward({ anchorNode, anchorOffset, isCollapsed }: Selection, range: Range): boolean {
	const startsAtEnd = anchorNode === range.endContainer && anchorOffset === range.endOffset;
	return startsAtEnd && !isCollapsed;
}

/** The characters the browser shows as selected. */
function shownRange(text: Element): TextSelection | undefined {
	const selection = document.getSelection();
	if (selection === null || selection.rangeCount === 0) return undefined;
	const range = selection.getRangeAt(0);
	const characters = charactersIn(text, range);
	return characters && { ...characters, isBackward: isBackward(selection, range) };
}

function isSame(one: TextSelection | undefined, other: TextSelection | null): boolean {
	const isSameWay = (one?.isBackward ?? false) === (other?.isBackward ?? false);
	return one?.start === other?.start && one?.end === other?.end && isSameWay;
}

/** Moves the browser's text cursor and selection to a range of the editable text, unless they are there. */
function showRange(text: Element, range: TextSelection): void {
	if (isSame(shownRange(text), range)) return;
	const [start, end] = [placeOf(text, range.start), placeOf(text, range.end)];
	const [from, to] = range.isBackward ? [end, start] : [start, end];
	document.getSelection()?.setBaseAndExtent(...from, ...to);
}

/** The text an input brings, such as typed characters or pasted text. */
function broughtText({ data, dataTransfer }: InputEvent): string | undefined {
	return data ?? dataTransfer?.getData("text/plain");
}

/** Runs what a person does in an editable text as commands, in place of the browser changing the page. */
class TextInput {
	private readonly session: Session;
	private readonly editedElement: () => HTMLElement | undefined;
	private isComposing = false;

	constructor(session: Session, editedElement: () => HTMLElement | undefined) {
		this.session = session;
		this.editedElement = editedElement;
	}

	private select(range: TextSelection | undefined): void {
		if (range === undefined || isSame(range, editedText())) return;
		const { start, end, isBackward: backward = false } = range;
		runCommand(this.session, "text.select", { start, end, backward });
	}

	private type(text: string): void {
		runCommand(this.session, "text.type", { text });
	}

	readonly followSelection = (): void => {
		const text = this.editedElement();
		if (text === undefined || this.isComposing || document.activeElement !== text) return;
		this.select(shownRange(text));
	};

	/** The browser tells of a selection it changed only later, when a menu may have the focus. */
	readonly noteSelection = (): void => {
		const text = this.editedElement();
		if (text !== undefined) this.select(shownRange(text));
	};

	readonly input = (event: InputEvent): void => {
		const text = this.editedElement();
		if (text === undefined || this.isComposing) return;
		event.preventDefault();
		const deletion = keyDeletion(event.inputType);
		if (deletion !== undefined) {
			this.noteSelection();
			runCommand(this.session, "text.delete", { ...deletion });
			return;
		}
		const typed = typedText({ inputType: event.inputType, text: broughtText(event) });
		if (typed === undefined) return;
		this.select(charactersIn(text, event.getTargetRanges()[0]));
		this.type(typed);
	};

	/** Each key, a shortcut too, acts where the text cursor is now, which the browser may not have told of yet. */
	readonly press = (event: KeyboardEvent): void => {
		this.followSelection();
		const move = keyMove(event);
		if (this.editedElement() === undefined || move === undefined || event.isComposing) return;
		event.preventDefault();
		runCommand(this.session, "text.move", { ...move });
	};

	/** While an input method composes, the browser changes the page itself. What it ends with is typed then. */
	readonly startComposing = (): void => {
		const text = this.editedElement();
		if (text === undefined) return;
		this.select(shownRange(text));
		this.type("");
		this.isComposing = true;
	};

	readonly endComposing = (event: CompositionEvent): void => {
		if (!this.isComposing) return;
		this.isComposing = false;
		this.type(event.data);
	};
}

/** Whether a control outside the slide has the focus, which it then keeps. */
function isFocusElsewhere(): boolean {
	return document.activeElement?.matches("button, input, [role='option']") ?? false;
}

/**
 * Lets a person type in the object whose text is edited. The browser draws the text cursor and
 * moves it by characters and lines; each change to the text runs as a command, which draws the text again.
 */
export function TextEditing(props: { session: Session; region: HTMLElement | undefined }) {
	const editedElement = () =>
		props.region?.querySelector<HTMLElement>("[contenteditable]") ?? undefined;
	const showCursor = (range: TextSelection) => {
		const text = editedElement();
		if (text === undefined) return;
		text.focus({ preventScroll: true });
		// Behind an open dialog the text takes no focus, and WebKit would forget a selection made then.
		if (document.activeElement === text) showRange(text, range);
	};
	// Follows the slide too, as each change draws its text again, which loses the browser's selection.
	createEffect(
		on([editedText, currentSlide], ([range], before) => {
			if (range !== null) showCursor(range);
			else if (before?.[0] && !isFocusElsewhere()) props.region?.focus({ preventScroll: true });
		}),
	);
	/** Shows the selection again where the focus comes back from a menu, as the browser may have lost it. */
	const showAgain = () => {
		const range = editedText();
		if (range !== null) showCursor(range);
	};
	const input = new TextInput(props.session, editedElement);
	listen(() => document, "selectionchange", input.followSelection);
	listen(() => props.region, "focusin", showAgain);
	listen(() => props.region, "contextmenu", input.noteSelection);
	listen(() => props.region, "keydown", input.press);
	listen(() => props.region, "beforeinput", input.input);
	listen(() => props.region, "compositionstart", input.startComposing);
	listen(() => props.region, "compositionend", input.endComposing);
	return null;
}
