/** How far an arrow key moves a divider, in pixels. */
const STEP = 10;

/** A pane's size, the sizes it can have, and the arrow keys that make it larger and smaller. */
interface KeyedPane {
	readonly size: number;
	readonly least: number;
	readonly most: number;
	readonly larger: string;
	readonly smaller: string;
}

/** The size that a key gives a pane, or undefined for a key that gives none: an arrow key a step more or less, Home the smallest and End the largest. */
export function sizeByKey(key: string, pane: KeyedPane): number | undefined {
	const { size, least, most, larger, smaller } = pane;
	const sizes: Readonly<Record<string, number>> = {
		[larger]: Math.min(most, size + STEP),
		[smaller]: Math.max(least, size - STEP),
		Home: least,
		End: most,
	};
	return sizes[key];
}
