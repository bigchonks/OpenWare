import { t } from "../text.ts";
import { choice, optionalFlag } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { HANDOUT_COUNTS, type HandoutCount } from "./pdf-slide-sheets.ts";
import { SHEET_CONTENTS, type SheetOptions } from "./sheets.ts";

/** What exporting and printing both ask of the pages. */
export type SheetSettings = Pick<
	SheetOptions,
	"what" | "perPage" | "order" | "frame" | "comments"
> & {
	/** Whether hidden slides are among those that are not chosen one by one. */
	readonly hidden: boolean;
};

/** How many slides a handout's page has when nobody says. */
const USUAL_COUNT = 6;

/** How many slides of a handout arguments ask for on a page. Throws when no handout has as many. */
function askedCount({ perPage = USUAL_COUNT }: Arguments): HandoutCount {
	const count = HANDOUT_COUNTS.find((each) => each === perPage);
	if (count !== undefined) return count;
	throw new Error(t("problem.choice", { name: "perPage", choices: HANDOUT_COUNTS.join(", ") }));
}

/** The settings of the pages that arguments ask for. Throws when they hold anything else. */
export function askedSheets(args: Arguments): SheetSettings {
	return {
		what: choice(args, "what", { choices: SHEET_CONTENTS, usual: "slides" }),
		perPage: askedCount(args),
		order: choice(args, "order", { choices: ["horizontal", "vertical"], usual: "horizontal" }),
		frame: optionalFlag(args, "frame") ?? false,
		hidden: optionalFlag(args, "hidden") ?? false,
		comments: optionalFlag(args, "comments") ?? false,
	};
}
