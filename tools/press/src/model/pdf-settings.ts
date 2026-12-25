import { t } from "../text.ts";
import { choice, optionalFlag, optionalText } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { PER_SHEET, SHEET_PAPERS, type SheetSettings } from "./sheet-layout.ts";

/** The pages that are taken: all, the one with the cursor, what is selected alone, or those that a list names. */
export const PAGE_RANGES = ["all", "current", "selection", "pages"] as const;

/** Which pages of the range are left. */
export const PARITIES = ["all", "odd", "even"] as const;

/** Which pages of a document go into a PDF, and how they are put on its sheets. */
export interface PageSettings extends SheetSettings {
	readonly range: (typeof PAGE_RANGES)[number];
	/** The pages of the range pages, such as 1, 3, 5-12. */
	readonly pages: string;
	readonly parity: (typeof PARITIES)[number];
	/** Whether tracked changes and comments show. */
	readonly markup: boolean;
}

/** What a PDF holds besides its pages. */
export interface PdfSettings extends PageSettings {
	/** Whether its information tells the document's title, author, subject and tags. */
	readonly properties: boolean;
	readonly tags: boolean;
	/** Whether each heading has a bookmark. */
	readonly bookmarks: boolean;
}

/** What a PDF holds besides its pages unless the user chooses otherwise. */
export const USUAL_PARTS = { properties: true, tags: true, bookmarks: false } as const;

/** How many pages an argument puts on one sheet. Throws for a number that no sheet is cut into. */
function perSheetArgument(args: Arguments): number {
	const { perSheet = 1 } = args;
	const known = PER_SHEET.find((each) => each === perSheet);
	if (known !== undefined) return known;
	throw new Error(t("problem.choice", { name: "perSheet", choices: PER_SHEET.join(", ") }));
}

/** The pages and sheets that arguments ask for, those left out as they usually are. */
export function pageSettings(args: Arguments): PageSettings {
	return {
		range: choice(args, "range", { choices: PAGE_RANGES, usual: "all" }),
		pages: optionalText(args, "pages") ?? "",
		parity: choice(args, "parity", { choices: PARITIES, usual: "all" }),
		perSheet: perSheetArgument(args),
		paper: choice(args, "paper", { choices: SHEET_PAPERS, usual: "none" }),
		markup: optionalFlag(args, "markup") ?? true,
	};
}
