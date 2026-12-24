import { listen } from "../../model/listen.ts";
import { type CharacterRange, charactersIn } from "../characters-in.ts";
import { isSameRange } from "../is-same-range.ts";
import { keyDeletion } from "../key-deletion.ts";
import { shownRange } from "../shown-range.ts";
import { typedText } from "../typed-text.ts";

/** A text that a person edits in the page, and what their editing does to it. */
export interface EditedText {
	/** Its element, or undefined while it is not being edited. */
	element(): HTMLElement | undefined;
	/** The characters that are selected of it. */
	selection(): CharacterRange | null;
	select(range: CharacterRange): void;
	/** Types over what is selected. */
	type(text: string): void;
	/** Does what Backspace or Delete does, alone or with Ctrl. */
	remove(deletion: NonNullable<ReturnType<typeof keyDeletion>>): void;
	/** Answers a key press, once the selection is where the browser has it. */
	press?(event: KeyboardEvent): void;
}

/** The text an input brings, such as typed characters or pasted text. */
function broughtText({ data, dataTransfer }: InputEvent): string | undefined {
	return data ?? dataTransfer?.getData("text/plain");
}

/** Follows what a person does in an editable text, in place of the browser changing the page. */
class InputFollower {
	private readonly edited: EditedText;
	private isComposing = false;

	constructor(edited: EditedText) {
		this.edited = edited;
	}

	private select(range: CharacterRange | undefined): void {
		if (range !== undefined && !isSameRange(range, this.edited.selection())) {
			this.edited.select(range);
		}
	}

	readonly followSelection = (): void => {
		const text = this.edited.element();
		if (text === undefined || this.isComposing || document.activeElement !== text) return;
		this.select(shownRange(text));
	};

	/** The browser tells of a selection it changed only later, when a menu may have the focus. */
	readonly noteSelection = (): void => {
		const text = this.edited.element();
		if (text !== undefined) this.select(shownRange(text));
	};

	readonly input = (event: InputEvent): void => {
		const text = this.edited.element();
		if (text === undefined || this.isComposing) return;
		event.preventDefault();
		const deletion = keyDeletion(event.inputType);
		if (deletion !== undefined) {
			this.noteSelection();
			this.edited.remove(deletion);
			return;
		}
		const typed = typedText({ inputType: event.inputType, text: broughtText(event) });
		if (typed === undefined) return;
		this.select(charactersIn(text, event.getTargetRanges()[0]));
		this.edited.type(typed);
	};

	/** Each key, a shortcut too, acts where the text cursor is now, which the browser may not have told of yet. */
	readonly press = (event: KeyboardEvent): void => {
		this.followSelection();
		this.edited.press?.(event);
	};

	/** While an input method composes, the browser changes the page itself. What it ends with is typed then. */
	readonly startComposing = (): void => {
		const text = this.edited.element();
		if (text === undefined) return;
		this.select(shownRange(text));
		this.edited.type("");
		this.isComposing = true;
	};

	readonly endComposing = (event: CompositionEvent): void => {
		if (!this.isComposing) return;
		this.isComposing = false;
		this.edited.type(event.data);
	};
}

/** Lets a person edit a text in `region`: the browser draws the text cursor, and each change goes to `edited`, which draws the text again. */
export function TextInput(props: { region: HTMLElement | undefined; edited: EditedText }) {
	const input = new InputFollower(props.edited);
	listen(() => document, "selectionchange", input.followSelection);
	listen(() => props.region, "contextmenu", input.noteSelection);
	listen(() => props.region, "keydown", input.press);
	listen(() => props.region, "beforeinput", input.input);
	listen(() => props.region, "compositionstart", input.startComposing);
	listen(() => props.region, "compositionend", input.endComposing);
	return null;
}
