import { fittedColumns } from "./fitted-columns.ts";

function sumOf(widths: readonly number[]): number {
	return widths.reduce((total, width) => total + width, 0);
}

/** The widths of columns once each is at least as wide as `least` tells. The others give what they can spare, and only then do the columns together get wider, up to `room`. */
export function widenedColumns(
	widths: readonly number[],
	least: readonly number[],
	room: number,
): number[] {
	const total = sumOf(widths);
	const needed = fittedColumns(least, Math.max(room, total));
	const grown = widths.map((width, at) => Math.max(width, needed[at] ?? 0));
	const spare = grown.map((width, at) => width - (needed[at] ?? 0));
	const available = sumOf(spare);
	const share = available === 0 ? 0 : Math.min(1, (sumOf(grown) - total) / available);
	return grown.map((width, at) => width - (spare[at] ?? 0) * share);
}
