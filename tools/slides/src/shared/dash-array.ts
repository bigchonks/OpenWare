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

/** A line's preset dash as SVG's stroke-dasharray. `width` is in points, and `cap` as a:ln names it. */
export function dashArray({
	dash,
	width,
	cap,
}: {
	readonly dash: string;
	readonly width: number;
	readonly cap: string;
}): string {
	const lengths = Object.hasOwn(DASHES, dash) ? DASHES[dash] : undefined;
	// Caps lie outside of a dash, so without room for them they would close the gaps.
	const room = cap === "flat" ? 0 : 1;
	return (
		lengths
			?.map((length, index) => (index % 2 === 0 ? length - room : length + room) * width)
			.join(" ") ?? "none"
	);
}
