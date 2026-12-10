/** Returns `pages` with a copy of each chosen page right after it; `newId` names each copy. */
export function withCopies<T extends { id: string }>(
	pages: readonly T[],
	chosen: ReadonlySet<string>,
	newId: (page: T) => string,
): T[] {
	return pages.flatMap((page) =>
		chosen.has(page.id) ? [page, { ...page, id: newId(page), copy: true }] : [page],
	);
}
