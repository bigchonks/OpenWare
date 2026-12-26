import { t } from "../text.ts";
import { choice, numberWithin, optionalFlag } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { MOST_INDENT } from "./indents.ts";
import {
	ALIGNMENTS,
	LINE_SPACINGS,
	OUTLINE_LEVELS,
	type ParagraphSettings,
	SPECIAL_INDENTS,
	SWITCH_NAMES,
	TIGHT_WRAPS,
} from "./paragraph-settings.ts";

/** The settings that some of have been given. */
export type GivenSettings = Partial<ParagraphSettings>;

type Range = readonly [least: number, most: number];

/** The most space beside a paragraph and the most of a special indent, in points. */
export const MOST_SPACE = 1584;
export const LINES_RANGE: Range = [0.06, 132];
export const HEIGHT_RANGE: Range = [0.7, 1584];

/** What a field holds, or undefined when it is left out. Throws a problem that names the field when it is out of range. */
function pointsIn(args: Arguments, name: string, [least, most]: Range, field: string) {
	const message = t("problem.field-points", { field, least, most });
	return numberWithin(args[name], [least, most], message);
}

/** What At holds: lines for Multiple and for the named multiples, which it turns into that, and points for the others. */
function numberAt(args: Arguments, lineSpacing: ParagraphSettings["lineSpacing"] | null) {
	const field = t("paragraph.at");
	if (lineSpacing === "At least" || lineSpacing === "Exactly") {
		return pointsIn(args, "at", HEIGHT_RANGE, field);
	}
	const [least, most] = LINES_RANGE;
	return numberWithin(args.at, LINES_RANGE, t("problem.field-lines", { field, least, most }));
}

function indentArguments(args: Arguments, isMirrored: boolean) {
	const [left, right] = isMirrored
		? [t("paragraph.inside"), t("paragraph.outside")]
		: [t("paragraph.left"), t("paragraph.right")];
	return {
		left: pointsIn(args, "left", [-MOST_INDENT, MOST_INDENT], left),
		right: pointsIn(args, "right", [-MOST_INDENT, MOST_INDENT], right),
		special: choice(args, "special", { choices: SPECIAL_INDENTS, usual: undefined }),
		by: pointsIn(args, "by", [0, MOST_INDENT], t("paragraph.by")),
	};
}

function isGiven([, value]: readonly [string, unknown]): boolean {
	return value !== undefined;
}

/** The settings that arguments give, for paragraphs that have `now`. Throws for a value that a setting cannot have. */
export function givenSettings(
	args: Arguments,
	now: { readonly [Name in "lineSpacing" | "mirrorIndents"]: ParagraphSettings[Name] | null },
): GivenSettings {
	const switches = SWITCH_NAMES.map((name) => [name, optionalFlag(args, name)] as const);
	const isMirrored = optionalFlag(args, "mirrorIndents") ?? now.mirrorIndents === true;
	const lineSpacing = choice(args, "lineSpacing", { choices: LINE_SPACINGS, usual: undefined });
	const given = {
		alignment: choice(args, "alignment", { choices: ALIGNMENTS, usual: undefined }),
		outlineLevel: choice(args, "outlineLevel", { choices: OUTLINE_LEVELS, usual: undefined }),
		...indentArguments(args, isMirrored),
		before: pointsIn(args, "before", [0, MOST_SPACE], t("paragraph.before")),
		after: pointsIn(args, "after", [0, MOST_SPACE], t("paragraph.after")),
		lineSpacing,
		at: numberAt(args, lineSpacing ?? now.lineSpacing),
		tightWrap: choice(args, "tightWrap", { choices: TIGHT_WRAPS, usual: undefined }),
		...Object.fromEntries(switches),
	};
	return Object.fromEntries(Object.entries(given).filter(isGiven));
}
