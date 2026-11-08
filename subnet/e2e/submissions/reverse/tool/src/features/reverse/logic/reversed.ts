/** The items in reverse order, leaving the original as it is. */
export function reversed<T>(items: readonly T[]): T[] {
	return [...items].reverse();
}
