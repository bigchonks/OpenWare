import { t } from "../text.ts";
import type { PageItem } from "./document.ts";

/** What a page's name is made of: the file it came from, its number there, and whether it is a
 * copy or an inserted blank page. */
type NamedPage = Pick<PageItem, "file" | "number" | "copy" | "blank">;

/** A page's name in the shown language, such as "alpha.pdf page 2", "alpha.pdf page 2 copy" or
 * "Blank page 1". */
export function pageName(page: NamedPage): string {
	if (page.blank !== undefined) return t("page.blank", { number: page.blank });
	const name = t("page.name", { file: page.file, number: page.number });
	return page.copy === true ? t("page.copy", { name }) : name;
}

/** Where a page came from, as its tile shows it: its file's name, or that it is a blank page. */
export function pageSource(page: NamedPage): string {
	return page.blank === undefined ? page.file : t("page.blank-source");
}
