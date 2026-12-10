import { type Commands, pageAction } from "../../model/command.ts";
import { arrangePages, lastSelected, pages } from "../../model/document.ts";
import { withBlank } from "./logic/with-blank.ts";

/** Puts a blank page the size of the last selected page right after it. Blank pages are numbered
 * after the highest one the document has, starting at 1. */
function insertBlankPage(): void {
	const after = lastSelected();
	if (after === undefined) return;
	const blank = Math.max(0, ...pages().map((page) => page.blank ?? 0)) + 1;
	const page = {
		...after,
		id: `blank#${blank}`,
		file: "Blank page",
		number: 1,
		copy: false,
		blank,
	};
	arrangePages((current) => withBlank(current, after.id, page));
}

/** Inserting a blank page after the last selected page. */
export const commands: Commands = { "pages.insert-blank": pageAction(insertBlankPage) };
