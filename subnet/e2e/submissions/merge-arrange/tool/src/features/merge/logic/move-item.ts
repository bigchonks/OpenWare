export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
	const moved = items[from];
	if (moved === undefined || to < 0 || to >= items.length || from === to) return [...items];
	const rest = items.filter((_, index) => index !== from);
	return [...rest.slice(0, to), moved, ...rest.slice(to)];
}
