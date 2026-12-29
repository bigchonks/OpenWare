/** Where a heading goes that is dropped among others, as the command that moves it takes it. */
export interface DropPlace {
	/** The number of the heading it is dropped at. */
	readonly to: number;
	readonly where: "before" | "after";
}

/** Where a heading goes that is dropped in a gap between those shown, given by their numbers, the first gap being above them all. Undefined where none shows. */
export function dropPlace(shown: readonly number[], gap: number): DropPlace | undefined {
	const below = shown[gap];
	const last = shown.at(-1);
	if (below !== undefined) return { to: below, where: "before" };
	return last === undefined ? undefined : { to: last, where: "after" };
}
