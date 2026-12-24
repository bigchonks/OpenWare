import { t } from "../text.ts";
import { selection } from "./document.ts";
import type { LaidPage } from "./layout.ts";
import { currentLayout, selectedPage } from "./state.ts";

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
