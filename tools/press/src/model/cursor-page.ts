import { t } from "../text.ts";
import { headerPage, selection } from "./document.ts";
import type { HeaderPlace } from "./header-place.ts";
import type { LaidPage } from "./layout.ts";
import { currentLayout, firstPageOf, selectedPage } from "./state.ts";

/** The place, from 0, of the page that the cursor is on. */
export function cursorPage(): number {
	return selectedPage(currentLayout(), selection()) - 1;
}

/** The page at a place from 0. Throws when the document has none there. */
export function laidPageAt(index: number): LaidPage {
	const page = currentLayout().pages[index];
	if (page === undefined) throw new Error(t("problem.no-page", { number: index + 1 }));
	return page;
}

/** The place, from 0, of the page that a header or footer is edited on. */
export function editedPage(edited: HeaderPlace): number {
	return headerPage() ?? Math.max(0, firstPageOf(currentLayout(), edited));
}
