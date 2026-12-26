import type { PressTabStop } from "@openware/tool-sdk/headless";

/** What is changed of the tab stops of a paragraph. */
export interface StopChanges {
	/** The positions of those that are cleared, before others are set. */
	readonly clear: readonly number[] | "all";
	/** Those that are set, each in place of the one at its position. */
	readonly stops: readonly PressTabStop[];
}

/** A position in twentieths of a point, as near as a file tells places apart. */
function placeOf(position: number): number {
	return Math.round(position * 20);
}

/** The tab stops, by position, once some of them are cleared and others set. */
export function editedStops(
	before: readonly PressTabStop[],
	{ clear, stops }: StopChanges,
): PressTabStop[] {
	const kept = clear === "all" ? [] : before;
	const cleared = clear === "all" ? [] : clear;
	const byPlace = new Map(kept.map((stop) => [placeOf(stop.position), stop]));
	for (const position of cleared) byPlace.delete(placeOf(position));
	for (const stop of stops) byPlace.set(placeOf(stop.position), stop);
	return [...byPlace.values()].sort((one, other) => one.position - other.position);
}
