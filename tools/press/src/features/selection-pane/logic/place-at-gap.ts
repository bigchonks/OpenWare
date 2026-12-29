/** A row of a list whose groups have what they hold in the rows below them. */
interface Row {
	readonly name: string;
	/** The name of the group that it is right inside of, or null for none. */
	readonly group: string | null;
}

/** The place, from 1, among those of its own group that a row gets when it is dropped in a gap between the rows, the first one being above them all. */
export function placeAtGap(rows: readonly Row[], moved: Row, gap: number): number {
	const above = rows.slice(0, gap);
	const others = above.filter(({ name, group }) => group === moved.group && name !== moved.name);
	return others.length + 1;
}
