import { cursorPage, laidPageAt } from "./cursor-page.ts";
import { isReadOnly, selection } from "./document.ts";
import { notePlace } from "./note-place.ts";
import type { OpenDocument, OpenSection } from "./open-document.ts";
import { selectedSections } from "./selected-sections.ts";
import { cursorPlace } from "./selection.ts";
import { view } from "./view.ts";

/** Whether page numbers cannot be changed: while Viewing, in a note, and in Web Layout and Outline view, which show no pages. */
export function takesNoNumbers(): boolean {
	const where = cursorPlace(selection())?.in ?? null;
	const hasPages = view() !== "web-layout" && view() !== "outline";
	return isReadOnly() || notePlace(where) !== undefined || !hasPages;
}

/** The sections that the selection touches, or that of the cursor's page while it is in a text box. */
export function numberedSections({ sections }: OpenDocument): readonly OpenSection[] {
	const selected = selectedSections();
	if (selected.length > 0) return selected;
	const { section } = laidPageAt(cursorPage());
	return sections.slice(section - 1, section);
}
