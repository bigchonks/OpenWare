/** Returns `pages` with `blank` put right after the page whose id is `afterId`. */
export function withBlank<T extends { id: string }>(
	pages: readonly T[],
	afterId: string,
	blank: T,
): T[] {
	return pages.flatMap((page) => (page.id === afterId ? [page, blank] : [page]));
}
