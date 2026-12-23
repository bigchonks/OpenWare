/**
 * The object a click selects, of those under the pointer, from the innermost to the group around
 * them all: the outermost, or inside a selected group the object one level deeper.
 */
export function clickedName(
	under: readonly string[],
	selected: ReadonlySet<string>,
): string | undefined {
	const level = under.findIndex((name) => selected.has(name));
	return level === -1 ? under.at(-1) : under[Math.max(0, level - 1)];
}
