/**
 * The position, from 1, that the first of the dragged slides takes when they are dropped before
 * the slide at `index`, counting from 0. Slides that move leave their places; copies do not.
 */
export function landingPosition(
	index: number,
	selected: readonly boolean[],
	copies: boolean,
): number {
	const leaving = copies ? 0 : selected.slice(0, index).filter((isSelected) => isSelected).length;
	return index - leaving + 1;
}
