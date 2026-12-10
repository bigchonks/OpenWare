/** Alternates the items of `first` and `second`, starting with `first`; leftovers go at the end. */
export function interleave<T>(first: readonly T[], second: readonly T[]): T[] {
	const result: T[] = [];
	for (let index = 0; index < Math.max(first.length, second.length); index++) {
		if (index < first.length) result.push(first[index] as T);
		if (index < second.length) result.push(second[index] as T);
	}
	return result;
}
