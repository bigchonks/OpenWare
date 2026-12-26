import { optionalNumberFrom } from "./arguments.ts";
import type { Arguments } from "./command.ts";

/** The sides of a text that have a margin, in the order that panes list them. */
export const MARGIN_SIDES = ["left", "right", "top", "bottom"] as const;

export type MarginSide = (typeof MARGIN_SIDES)[number];

/** The space around a text, in points. */
export type Margins = Readonly<Record<MarginSide, number>>;

/** The largest margin, in points. */
export const MOST_MARGIN = 1584;

/** The margins that arguments give in points, those left out undefined. `labelOf` names the field of each in a problem. */
export function givenMargins(
	args: Arguments,
	labelOf: (side: MarginSide) => string,
): Partial<Margins> {
	const given = MARGIN_SIDES.map((side) => {
		const range = { label: labelOf(side), least: 0, most: MOST_MARGIN } as const;
		const margin = optionalNumberFrom(args, side, { ...range, problem: "problem.range-points" });
		return [side, margin] as const;
	});
	return Object.fromEntries(given.filter(([, margin]) => margin !== undefined));
}
