import { onCleanup, onMount } from "solid-js";
import { pressedKeys } from "../shared/pressed-keys.ts";
import type { MenuAction } from "../shared/ui/menu-list.tsx";

/** Runs the action whose shortcut is pressed anywhere in the tool, except while a dialog waits for its answer. */
export function Shortcuts(props: { actions: readonly MenuAction[] }) {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.defaultPrevented || document.querySelector("dialog[open]") !== null) return;
		const keys = pressedKeys(event);
		const action = props.actions.find((each) => each.shortcuts?.includes(keys));
		if (action === undefined) return;
		event.preventDefault();
		if (!action.disabled) action.run?.();
	};
	onMount(() => document.addEventListener("keydown", onKeyDown));
	onCleanup(() => document.removeEventListener("keydown", onKeyDown));
	return null;
}
