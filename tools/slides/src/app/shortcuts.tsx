import { onCleanup, onMount } from "solid-js";
import type { MenuAction } from "./menu-list.tsx";

/** An action that keys run, whether or not a menu holds it. */
export type Shortcut = Pick<MenuAction, "shortcut" | "disabled" | "run">;

/** The keys of a key press as the spec writes a shortcut, such as Ctrl+Shift+Z, with Command on macOS as Ctrl. */
function pressedKeys(event: KeyboardEvent): string {
	const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
	const held = { Ctrl: event.ctrlKey || event.metaKey, Alt: event.altKey, Shift: event.shiftKey };
	const names = Object.entries(held).flatMap(([name, isHeld]) => (isHeld ? [name] : []));
	return [...names, key].join("+");
}

/** Whether something else answers a key press: a part of the tool that did already, or an open dialog. */
function isTaken(event: KeyboardEvent): boolean {
	return event.defaultPrevented || document.querySelector("dialog[open]") !== null;
}

/** Runs the action whose shortcut is pressed, unless it is disabled. */
function runPressed(event: KeyboardEvent, actions: readonly Shortcut[]): void {
	const keys = pressedKeys(event);
	const action = actions.find((each) => each.shortcut === keys);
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
