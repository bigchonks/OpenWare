import { createSignal } from "solid-js";

/** Whether the dialog with the options of a table or of its cells is open, or null. */
const [optionsDialog, setOptionsDialog] = createSignal<"table" | "cell" | null>(null);

export { optionsDialog };

export function openTableOptions(): void {
	setOptionsDialog("table");
}

export function openCellOptions(): void {
	setOptionsDialog("cell");
}

export function closeOptions(): void {
	setOptionsDialog(null);
}
