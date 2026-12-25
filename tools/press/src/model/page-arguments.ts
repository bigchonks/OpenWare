import { t } from "../text.ts";
import { pointsBetween, wholeNumber } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { selection } from "./document.ts";
import type { LaidPage } from "./layout.ts";
import { drawingLayout } from "./shown-layout.ts";
import { selectedPage } from "./state.ts";

/** How far outside a page a point may be, in points: as far as the largest page is wide. */
const OUTSIDE = 1584;

/** A place across or down a page of a length, no farther outside than a point may be. */
export function nearPage(place: number, length: number): number {
	return Math.min(length + OUTSIDE, Math.max(-OUTSIDE, place));
}

/** A point on a page, in points from its top-left corner. */
export interface Point {
	readonly x: number;
	readonly y: number;
}

/** The page that an argument counts from 1, or that of the cursor or the selected object when it is left out. */
export function pageArgument(args: Arguments, name: string): LaidPage {
	const layout = drawingLayout();
	const number =
		args[name] === undefined ? selectedPage(layout, selection()) : wholeNumber(args, name);
	const page = layout.pages[number - 1];
	if (page === undefined) throw new Error(t("problem.no-page", { number }));
	return page;
}

/** The point of a page that two arguments give. */
export function pointArgument(
	args: Arguments,
	[across, down]: readonly [string, string],
	page: LaidPage,
): Point {
	const within = (side: number) => ({ least: -OUTSIDE, most: Math.ceil(side) + OUTSIDE });
	return {
		x: pointsBetween(args, across, within(page.width)),
		y: pointsBetween(args, down, within(page.height)),
	};
}
