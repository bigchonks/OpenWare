/** The lengths of each dash and gap of the preset dashes, in line widths. */
const DASHES: Readonly<Record<string, readonly number[]>> = {
	dot: [1, 3],
	sysDot: [1, 1],
	dash: [4, 3],
	sysDash: [3, 1],
	lgDash: [8, 3],
	dashDot: [4, 3, 1, 3],
	sysDashDot: [3, 1, 1, 1],
	lgDashDot: [8, 3, 1, 3],
	lgDashDotDot: [8, 3, 1, 3, 1, 3],
	sysDashDotDot: [3, 1, 1, 1, 1, 1],
};

/** A preset dash as SVG's stroke-dasharray for a line `width` points wide. */
export function dashArray(preset: string, width: number): string {
	const lengths = Object.hasOwn(DASHES, preset) ? DASHES[preset] : undefined;
	return lengths?.map((length) => length * width).join(" ") ?? "none";
}
