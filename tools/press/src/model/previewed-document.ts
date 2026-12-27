import { createSignal } from "solid-js";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";

/** What the pages show in place of the document while a choice of a menu is pointed at, or null. */
const [previewedDocument, setPreviewedDocument] = createSignal<OpenDocument | null>(null);

export { previewedDocument };

/** Has the pages show how the document would be, or with null how it is. Nothing of it is kept. */
export function showPreview(pack: OfficePackage | null): void {
	setPreviewedDocument(pack === null ? null : openDocument(pack));
}
