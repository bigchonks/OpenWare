import { listen } from "../model/listen.ts";
import type { MenuAction } from "./menu-list.tsx";

/** An action that keys run, whether or not a menu holds it. */
export type Shortcut = Pick<MenuAction, "shortcut" | "disabled" | "run">;

/** The keys whose character changes with Shift, by their places on the keyboard, as the spec writes their shortcuts. */
const SHIFTED: Readonly<Record<string, string>> = {
	Period: ">",
	Comma: "<",
	BracketLeft: "[",
	BracketRight: "]",
	Equal: "=",
	Minus: "-",
	Digit1: "1",
	Digit9: "9",
};

/** The keys of a key press as menus show a shortcut, such as Ctrl+Shift+Z or Alt+Left, with Command on macOS as Ctrl. */
function pressedKeys(event: KeyboardEvent): string {
	const shifted = event.shiftKey ? SHIFTED[event.code] : undefined;
	// Option on macOS types another character than the key's letter.
	const letter = event.altKey ? /^Key([A-Z])$/.exec(event.code)?.[1] : undefined;
	const named = event.key === " " ? "Space" : event.key.replace(/^Arrow/, "");
	const key = shifted ?? letter ?? (named.length === 1 ? named.toUpperCase() : named);
	const held = { Ctrl: event.ctrlKey || event.metaKey, Alt: event.altKey, Shift: event.shiftKey };
	const names = Object.entries(held).flatMap(([name, isHeld]) => (isHeld ? [name] : []));
	return [...names, key].join("+");
}

/** The keys of a shortcut in one order, as some are written Shift+Alt+N and others Alt+Shift+Left. */
function inOrder(shortcut: string | undefined): string | undefined {
	return shortcut?.split("+").sort().join("+");
}

/** Whether a key press edits what is typed in a box, such as the Font box, or in the notes. */
function editsTyped({ target, key, ctrlKey, metaKey }: KeyboardEvent): boolean {
	if (!(target instanceof HTMLElement)) return false;
	const isBox = target instanceof HTMLInputElement;
	if (key === "Delete" || key === "Backspace") return isBox || target.isContentEditable;
	return isBox && (ctrlKey || metaKey) && key.toLowerCase() === "a";
}

/** Whether something else answers a key press: a part of the tool that did already, a box being typed in, or an open dialog that waits for its answer. */
function isTaken(event: KeyboardEvent): boolean {
	if (event.defaultPrevented || editsTyped(event)) return true;
	return document.querySelector("dialog[open]:not([aria-modal='false'])") !== null;
}

/** Runs the action whose shortcut is pressed, unless it is disabled. */
function runPressed(event: KeyboardEvent, actions: readonly Shortcut[]): void {
	const keys = inOrder(pressedKeys(event));
	const action = actions.find((each) => inOrder(each.shortcut) === keys);
	if (action === undefined) return;
	event.preventDefault();
	if (!action.disabled) action.run();
}

/**
 * Runs the action whose shortcut is pressed anywhere in the tool, or only while the focus is in
 * the part `within` gives, except while a dialog waits for its answer.
 */
export function Shortcuts(props: {
	actions: readonly Shortcut[];
	within?: () => HTMLElement | undefined;
}) {
	// The keys of a part answer first, as events reach it before the whole page.
	const target = () => (props.within === undefined ? document : props.within());
	listen(target, "keydown", (event) => {
		if (!isTaken(event)) runPressed(event, props.actions);
	});
	return null;
}
