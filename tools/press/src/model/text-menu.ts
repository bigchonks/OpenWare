import { createSignal } from "solid-js";

/** How often a command asked for the menu that a right-click on the text opens, each time at the cursor. */
const [textMenuCalls, setTextMenuCalls] = createSignal(0);

export { textMenuCalls };

/** Opens the menu of the text at the cursor. */
export function openTextMenu(): void {
	setTextMenuCalls((before) => before + 1);
}
