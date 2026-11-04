export function removeItem<T>(items: readonly T[], index: number): T[] {
	return items.filter((_, position) => position !== index);
}
