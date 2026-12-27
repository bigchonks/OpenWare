import type { ColumnWidth } from "./equal-columns.ts";
import { type Preset, presetColumns } from "./preset-columns.ts";

const EQUAL: readonly Preset[] = ["One", "Two", "Three"];

/** How far a width may be from a preset's and still count as that one, since files hold whole twentieths of a point. */
const NEAR = 0.5;

/** The preset that columns are, whatever the space between them, or undefined for others. */
export function presetOf(
	columns: readonly ColumnWidth[],
	isEqual: boolean,
	room: number,
): Preset | undefined {
	if (isEqual || columns.length === 1) return EQUAL[columns.length - 1];
	const spacing = columns[0]?.spacing ?? 0;
	return (["Left", "Right"] as const).find((preset) => {
		const wanted = presetColumns(preset, spacing, room);
		return (
			wanted.length === columns.length &&
			wanted.every(({ width }, at) => Math.abs(width - (columns[at]?.width ?? 0)) <= NEAR)
		);
	});
}
