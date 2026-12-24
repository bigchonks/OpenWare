import { onCleanup, onMount } from "solid-js";
import type { MenuAction } from "./menu-list.tsx";

/** An action that keys run, whether or not a menu holds it. */
export type Shortcut = Pick<MenuAction, "shortcut" | "disabled" | "run">;

/** The keys whose character changes with Shift, by their places on the keyboard, as the spec writes their shortcuts. */
const SHIFTED: Readonly<Record<string, string>> = {
	Period: ">",
	Comma: "<",
	BracketLeft: "[",
	BracketRight: "]",
};

/** The keys of a key press as menus show a shortcut, such as Ctrl+Shift+Z or Alt+Left, with Command on macOS as Ctrl. */
function pressedKeys(event: KeyboardEvent): string {
	const shifted = event.shiftKey ? SHIFTED[event.code] : undefined;
	// Option on macOS types another character than the key's letter.
	const letter = event.altKey ? /^Key([A-Z])$/.exec(event.code)?.[1] : undefined;
	const named = event.key.replace(/^Arrow/, "");
	const key = shifted ?? letter ?? (named.length === 1 ? named.toUpperCase() : named);
	const held = { Ctrl: event.ctrlKey || event.metaKey, Alt: event.altKey, Shift: event.shiftKey };
	const names = Object.entries(held).flatMap(([name, isHeld]) => (isHeld ? [name] : []));
	return [...names, key].join("+");
}

/** The keys of a shortcut in one order, as some are written Shift+Alt+N and others Alt+Shift+Left. */
function inOrder(shortcut: string | undefined): string | undefined {
	return shortcut?.split("+").sort().join("+");
}

/** Whether a key press selects all of what is typed in a box, such as the Font box. */
function selectsTyped({ target, key, ctrlKey, metaKey }: KeyboardEvent): boolean {
	return target instanceof HTMLInputElement && (ctrlKey || metaKey) && key.toLowerCase() === "a";
}

/** Whether something else answers a key press: a part of the tool that did already, a box being typed in, or an open dialog. */
function isTaken(event: KeyboardEvent): boolean {
	if (event.defaultPrevented || selectsTyped(event)) return true;
	return document.querySelector("dialog[open]") !== null;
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
	const isOutside = (target: EventTarget | null) =>
		props.within !== undefined && !props.within()?.contains(target as Node | null);
	const onKeyDown = (event: KeyboardEvent) => {
		if (!isTaken(event) && !isOutside(event.target)) runPressed(event, props.actions);
	};
	onMount(() => document.addEventListener("keydown", onKeyDown));
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	return null;
}
