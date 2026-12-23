import { onCleanup, onMount } from "solid-js";
import type { MenuAction } from "./menu-button.tsx";

/** An action that keys run, whether or not a menu holds it. */
export type Shortcut = Pick<MenuAction, "shortcut" | "disabled" | "run">;

/** The keys of a key press as the spec writes a shortcut, such as Ctrl+Shift+Z, with Command on macOS as Ctrl. */
function pressedKeys(event: KeyboardEvent): string {
	const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
	const held = { Ctrl: event.ctrlKey || event.metaKey, Alt: event.altKey, Shift: event.shiftKey };
	const names = Object.entries(held).flatMap(([name, isHeld]) => (isHeld ? [name] : []));
	return [...names, key].join("+");
}

/** Runs the action whose shortcut is pressed anywhere in the tool, except while a dialog waits for its answer. */
export function Shortcuts(props: { actions: readonly Shortcut[] }) {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.defaultPrevented || document.querySelector("dialog[open]") !== null) return;
		const keys = pressedKeys(event);
		const action = props.actions.find((each) => each.shortcut === keys);
		if (action === undefined) return;
		event.preventDefault();
		if (!action.disabled) action.run();
	};
	onMount(() => document.addEventListener("keydown", onKeyDown));
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	return null;
}
