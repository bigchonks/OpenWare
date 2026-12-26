/** Where an item of a list is on the page, from its top to the end of what belongs to it. */
interface Extent {
	readonly top: number;
	readonly bottom: number;
}

/** The place among `items`, counting from 0, that one dropped at `y` goes before: that of the first item whose middle is below it, or the end. */
export function extentLanding(items: readonly Extent[], y: number): number {
	const found = items.findIndex(({ top, bottom }) => y < (top + bottom) / 2);
	return found === -1 ? items.length : found;
}
