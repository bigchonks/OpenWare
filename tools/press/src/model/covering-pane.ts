import { onCleanup, onMount } from "solid-js";
import { isPhone } from "./touch.ts";

/** What takes Escape for itself: an open menu or list, and a dialog. */
const TAKERS = "[role='menu'], [aria-expanded='true'], dialog";

/** Closes a pane on Escape on a phone, where it covers the tool, wherever the focus is behind it. */
export function closeCoveringPane(close: () => void): void {
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape" || !isPhone()) return;
		if (event.target instanceof Element && event.target.closest(TAKERS) !== null) return;
		event.preventDefault();
		event.stopPropagation();
		close();
	};
	onMount(() => document.addEventListener("keydown", onKeyDown, { capture: true }));
	onCleanup(() => document.removeEventListener("keydown", onKeyDown, { capture: true }));
}
