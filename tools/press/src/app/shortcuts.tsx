import { onCleanup, onMount } from "solid-js";
import type { MenuAction } from "../model/menu-action.ts";
import { pressedKeys } from "../shared/pressed-keys.ts";

/** The keys that a text field keeps for its own text. */
const FIELD_KEYS = ["A", "C", "V", "X", "Y", "Z"].map((key) => `Ctrl+${key}`);

/** Runs the action whose shortcut is pressed anywhere in the tool, except while a dialog waits for its answer. */
export function Shortcuts(props: { actions: readonly MenuAction[] }) {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.defaultPrevented || document.querySelector("dialog[open]") !== null) return;
		const keys = pressedKeys(event);
		if (event.target instanceof HTMLInputElement && FIELD_KEYS.includes(keys)) return;
		const action = props.actions.find((each) => each.shortcuts?.includes(keys));
		if (action === undefined) return;
		event.preventDefault();
		if (!action.disabled) action.run?.();
	};
	onMount(() => document.addEventListener("keydown", onKeyDown));
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	return null;
}
