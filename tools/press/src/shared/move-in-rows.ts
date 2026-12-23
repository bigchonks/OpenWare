/** The places in the rows that things laid out one after another fill, each by its number. */
function rowsOf(items: readonly HTMLElement[]): number[][] {
	const numbers = items.map((_, index) => index);
	const top = (index: number) => Math.round(items[index]?.getBoundingClientRect().top ?? 0);
	return [...Map.groupBy(numbers, top).values()];
}

/** The item a key goes to from the one at `at`, or undefined where the key moves nowhere. */
function targetOf(items: readonly HTMLElement[], at: number, key: string): number | undefined {
	if (key === "Home") return 0;
	if (key === "End") return items.length - 1;
	const rows = rowsOf(items);
	const row = rows.findIndex((each) => each.includes(at));
	const column = rows[row]?.indexOf(at) ?? 0;
	if (key === "ArrowLeft") return rows[row]?.[column - 1];
	if (key === "ArrowRight") return rows[row]?.[column + 1];
	const step = new Map([
		["ArrowDown", 1],
		["ArrowUp", row < 0 ? 0 : -1],
	]).get(key);
	const next = step === undefined ? undefined : rows.at((row + step) % rows.length);
	return next?.[Math.min(column, next.length - 1)];
}

/** Moves the focus among things laid out in rows, such as a menu's items, on the arrow keys, Home and End. Tells whether it moved. */
export function moveInRows(items: readonly HTMLElement[], key: string): boolean {
	const at = items.findIndex((item) => item.matches(":focus"));
	const target = items[targetOf(items, at, key) ?? -1];
	target?.focus();
	return target !== undefined;
}
