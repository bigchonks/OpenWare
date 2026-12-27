import type { ColumnWidth } from "./equal-columns.ts";

/** What is typed for one of the columns. */
export interface TypedColumn extends Partial<ColumnWidth> {
	/** Its place, from 0. */
	readonly at: number;
}

function sum(values: readonly number[]): number {
	return values.reduce((total, value) => total + value, 0);
}

/** Columns once a width or a space of one is typed: those whose width is not typed share what it leaves of `room`, each as large a part as before. */
export function retypedColumns(
	columns: readonly ColumnWidth[],
	{ at, ...typed }: TypedColumn,
	room: number,
): ColumnWidth[] {
	const changed = columns.map((column, place) => (place === at ? { ...column, ...typed } : column));
	const isKept = (place: number) => typed.width !== undefined && place === at;
	const kept = isKept(at) ? (typed.width ?? 0) : 0;
	const left = Math.max(0, room - kept - sum(changed.map(({ spacing }) => spacing)));
	const sharing = changed.filter((_, place) => !isKept(place));
	const before = sum(sharing.map(({ width }) => width));
	const share = (width: number) =>
		before > 0 ? (width / before) * left : left / Math.max(1, sharing.length);
	return changed.map((column, place) =>
		isKept(place) ? column : { ...column, width: share(column.width) },
	);
}
