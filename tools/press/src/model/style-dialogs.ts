import { createSignal } from "solid-js";
import { findStyle } from "./apply-style.ts";
import { currentDocument, isReadOnly } from "./document.ts";

/** A dialog that makes a style, or that changes, renames or deletes the one with a name. */
export type StyleDialog =
	| { readonly kind: "create" }
	| { readonly kind: "modify" | "rename" | "delete"; readonly style: string };

/** The dialog that is open, or null for none. */
const [styleDialog, setStyleDialog] = createSignal<StyleDialog | null>(null);

export { styleDialog };

export function openStyleDialog(dialog: StyleDialog): void {
	setStyleDialog(dialog);
}

export function closeStyleDialog(): void {
	setStyleDialog(null);
}

/** Whether there is a style with a name whose settings can be changed now, which those of the default one of text cannot. */
export function canChangeStyle(name: string): boolean {
	const style = isReadOnly() ? undefined : findStyle(currentDocument(), name);
	return style !== undefined && !(style.type === "character" && style.isDefault);
}
