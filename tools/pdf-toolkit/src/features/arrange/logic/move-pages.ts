/** Moves the pages whose ids are in `moving` next to page `target`, before it or `after` it,
 * keeping their order. Returns the list unchanged when the target is one of the moving pages. */
export function movePages<T extends { id: string }>(
	list: readonly T[],
	moving: ReadonlySet<string>,
	target: string,
	after: boolean,
): T[] {
	if (moving.has(target)) return [...list];
	const moved = list.filter((page) => moving.has(page.id));
	const rest = list.filter((page) => !moving.has(page.id));
	const index = rest.findIndex((page) => page.id === target);
	if (index === -1) return [...list];
	const at = after ? index + 1 : index;
	return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}
