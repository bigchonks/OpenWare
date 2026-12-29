import type { PressTabStop } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { choice, numberWithin } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { TAB_ALIGNMENTS, TAB_LEADERS, type TabAlignment } from "./paragraph-tabs.ts";

/** The furthest a tab stop goes to either side, in points. */
export const MOST_POSITION = 1584;

/** The position of a tab stop that an argument holds. Throws a problem for any other value. */
export function stopPosition(value: unknown): number {
	const message = t("problem.tab-position", { least: -MOST_POSITION, most: MOST_POSITION });
	const position = numberWithin(value, [-MOST_POSITION, MOST_POSITION], message);
	if (position === undefined) throw new Error(message);
	return position;
}

/** The alignment that a tab stop's arguments give, Left where they give none. */
export function stopAlignment(args: Arguments): TabAlignment {
	return choice(args, "alignment", { choices: TAB_ALIGNMENTS, usual: "Left" });
}

function stopOf(value: unknown): PressTabStop {
	if (typeof value !== "object" || value === null) throw new Error(t("problem.tab-stops"));
	const args: Arguments = { ...value };
	return {
		position: stopPosition(args.position),
		alignment: stopAlignment(args),
		leader: choice(args, "leader", { choices: TAB_LEADERS, usual: "None" }),
	};
}

/** The tab stops that an argument lists. Throws a problem for anything but a list of them. */
export function stopsGiven(stops: unknown): PressTabStop[] {
	if (!Array.isArray(stops)) throw new Error(t("problem.tab-stops"));
	return stops.map(stopOf);
}
