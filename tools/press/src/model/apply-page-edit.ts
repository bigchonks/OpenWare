import { editedPage } from "./cursor-page.ts";
import { applyEdit, selection, setHeaderPage } from "./document.ts";
import { editedHeader } from "./edited-header.ts";
import { formattingMarks } from "./formatting-marks.ts";
import { type HeaderPlace, headerIn, isSameHeader } from "./header-place.ts";
import { layOut } from "./layout.ts";
import { openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { cursorAt, type Selection } from "./selection.ts";

/** The header or footer that is edited, as pages show it once the document is `pack`, its cursor staying where the page still shows the same one. */
function selectionAfter(pack: OfficePackage, edited: HeaderPlace, page: number): Selection {
	const { pages } = layOut(openDocument(pack), formattingMarks());
	const place = pages[Math.min(page, pages.length - 1)]?.[edited.side].place;
	if (place === undefined || isSameHeader(place, edited)) return selection();
	return cursorAt({ in: headerIn(place), paragraph: 1, offset: 0 });
}

/** Applies an edit that may change which pages have headers of their own. One that is edited gives way to the one that its page shows then. */
export function applyPageEdit(edit: Parameters<typeof applyEdit>[0]): void {
	const edited = editedHeader();
	if (edited === undefined) {
		applyEdit(edit);
		return;
	}
	const page = editedPage(edited);
	applyEdit({ ...edit, selection: selectionAfter(edit.pack, edited, page) });
	setHeaderPage(page);
}
