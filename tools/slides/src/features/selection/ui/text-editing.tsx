import { createEffect, on } from "solid-js";
import { currentSlide, type TextRange } from "../../../model/document.ts";
import { editedText } from "../../../model/object-selection.ts";
import { typedText } from "../logic/typed-text.ts";
import { listen, runCommand, type Session } from "../state.ts";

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

/** The characters the browser shows as selected. */
function shownRange(text: Element): TextRange | undefined {
	const selection = document.getSelection();
	return charactersIn(text, selection?.rangeCount ? selection.getRangeAt(0) : undefined);
}

function isSame(one: TextRange | undefined, other: TextRange | null): boolean {
	return one?.start === other?.start && one?.end === other?.end;
}

/** Moves the browser's text cursor and selection to a range of the editable text, unless they are there. */
function showRange(text: Element, range: TextRange): void {
	if (isSame(shownRange(text), range)) return;
	const [start, end] = [placeOf(text, range.start), placeOf(text, range.end)];
	document.getSelection()?.setBaseAndExtent(...start, ...end);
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

	private select(range: TextRange | undefined): void {
		if (range === undefined || isSame(range, editedText())) return;
		runCommand(this.session, "text.select", { ...range });
	}

	private type(text: string): void {
		runCommand(this.session, "text.type", { text });
	}

	readonly followSelection = (): void => {
		const text = this.editedElement();
		if (text === undefined || this.isComposing || document.activeElement !== text) return;
		this.select(shownRange(text));
	};

	readonly input = (event: InputEvent): void => {
		const text = this.editedElement();
		if (text === undefined || this.isComposing) return;
		event.preventDefault();
		const typed = typedText({ inputType: event.inputType, text: broughtText(event) });
		if (typed === undefined) return;
		this.select(charactersIn(text, event.getTargetRanges()[0]));
		this.type(typed);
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
 * moves it; each change to the text runs as a command, which draws the text again.
 */
export function TextEditing(props: { session: Session; region: HTMLElement | undefined }) {
	const editedElement = () =>
		props.region?.querySelector<HTMLElement>("[contenteditable]") ?? undefined;
	const showCursor = (range: TextRange) => {
		const text = editedElement();
		if (text === undefined) return;
		text.focus({ preventScroll: true });
		showRange(text, range);
	};
	// Follows the slide too, as each change draws its text again, which loses the browser's selection.
	createEffect(
		on([editedText, currentSlide], ([range], before) => {
			if (range !== null) showCursor(range);
			else if (before?.[0] && !isFocusElsewhere()) props.region?.focus({ preventScroll: true });
		}),
	);
	const input = new TextInput(props.session, editedElement);
	listen(() => document, "selectionchange", input.followSelection);
	listen(() => props.region, "beforeinput", input.input);
	listen(() => props.region, "compositionstart", input.startComposing);
	listen(() => props.region, "compositionend", input.endComposing);
	return null;
}
