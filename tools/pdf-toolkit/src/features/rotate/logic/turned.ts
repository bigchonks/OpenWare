/** The pages, with each page whose key is in `keys` turned by `degrees` clockwise. */
export function turned<T extends { key: string; rotation: number }>(
	pages: readonly T[],
	keys: ReadonlySet<string>,
	degrees: number,
): T[] {
	return pages.map((page) =>
		keys.has(page.key) ? { ...page, rotation: (page.rotation + degrees + 360) % 360 } : page,
	);
}
