import { applyEdit, currentDocument, selection } from "./document.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";

/** A change to how the whole document looks. */
interface DesignChange {
	/** The name of its step of Undo. */
	readonly name: string;
	change(document: OpenDocument): OfficePackage;
	/** The part of the look that it changes, which tells whether it changes anything. */
	lookOf(document: OpenDocument): unknown;
}

/** Changes the look of the whole document as one step of Undo, unless it has the look already. */
export function applyDesign(design: DesignChange): void {
	const { name, change, lookOf } = design;
	const document = currentDocument();
	const pack = change(document);
	const before = JSON.stringify(lookOf(document));
	if (JSON.stringify(lookOf(openDocument(pack))) === before) return;
	applyEdit({ name, pack, selection: selection(), repeat: () => applyDesign(design) });
}
