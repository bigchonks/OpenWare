import { t } from "../text.ts";
import { openPackage } from "./document.ts";
import { changeGridView } from "./drawing-grid.ts";
import { keptGrid } from "./new-document-defaults.ts";
import type { OfficePackage } from "./package.ts";

/** How many documents the session has started, which numbers the next one's name. */
let started = 0;

/** Has the numbering of new documents start again. */
export function restartNumbering(): void {
	started = 0;
}

/** Opens a package as a new document that no file holds yet, named by its number. */
export function startDocument(pack: OfficePackage): void {
	started += 1;
	openPackage(t("file.new-name", { number: started }), null, pack);
	changeGridView(keptGrid());
}
