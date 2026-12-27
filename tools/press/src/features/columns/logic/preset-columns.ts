import { type ColumnWidth, equalColumns } from "./equal-columns.ts";

export type Preset = "One" | "Two" | "Three" | "Left" | "Right";

/** Two columns, the first as wide as one of three equal ones and the other taking the rest. */
function narrowFirst(spacing: number, room: number): readonly [number, number] {
	const narrow = Math.max(0, (room - 2 * spacing) / 3);
	return [narrow, Math.max(0, room - spacing - narrow)];
}

/** The columns of a preset, which together fill `room`. */
export function presetColumns(preset: Preset, spacing: number, room: number): ColumnWidth[] {
	const [narrow, wide] = narrowFirst(spacing, room);
	switch (preset) {
		case "One":
			return equalColumns(1, spacing, room);
		case "Two":
			return equalColumns(2, spacing, room);
		case "Three":
			return equalColumns(3, spacing, room);
		case "Left":
			return [
				{ width: narrow, spacing },
				{ width: wide, spacing: 0 },
			];
		case "Right":
			return [
				{ width: wide, spacing },
				{ width: narrow, spacing: 0 },
			];
	}
}
