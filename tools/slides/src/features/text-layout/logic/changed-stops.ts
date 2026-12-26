interface TabStop {
	readonly position: number;
}

/** What to change in a list of tab stops. */
export interface StopChange<Stop> {
	/** The positions of the stops to take away, or all of them. */
	readonly clear: readonly number[] | "all";
	/** The stops to set, each in place of any at its position. */
	readonly set: readonly Stop[];
}

/** How near each other two stops are the same, in points: less than files can tell. */
const SAME = 0.01;

/** A list of tab stops once some are cleared and then some set, from left to right. */
export function changedStops<Stop extends TabStop>(
	stops: readonly Stop[],
	{ clear, set }: StopChange<Stop>,
): Stop[] {
	const isAt = (positions: readonly number[], { position }: Stop) =>
		positions.some((each) => Math.abs(each - position) < SAME);
	const kept = clear === "all" ? [] : stops.filter((stop) => !isAt(clear, stop));
	return set
		.reduce<Stop[]>(
			(list, added) => [...list.filter((stop) => !isAt([added.position], stop)), added],
			kept,
		)
		.sort((one, other) => one.position - other.position);
}
