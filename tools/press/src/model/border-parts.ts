/** The lines and gaps in turn, from the outside in, of each border that is more than one line. They are in widths of one line. */
const PARTS: Readonly<Record<string, readonly number[]>> = {
	double: [1, 1, 1],
	triple: [1, 1, 1, 1, 1],
	thickThinSmallGap: [1, 0.5, 0.5],
	thinThickSmallGap: [0.5, 0.5, 1],
	thinThickThinSmallGap: [0.5, 0.5, 1, 0.5, 0.5],
	thickThinMediumGap: [1, 1, 0.5],
	thinThickMediumGap: [0.5, 1, 1],
	thinThickThinMediumGap: [0.5, 1, 1, 1, 0.5],
	thickThinLargeGap: [1, 2, 0.5],
	thinThickLargeGap: [0.5, 2, 1],
	thinThickThinLargeGap: [0.5, 2, 1, 2, 0.5],
	wave: [3],
	doubleWave: [3, 0, 3],
	threeDEmboss: [0.5, 0, 0.5],
	threeDEngrave: [0.5, 0, 0.5],
	outset: [0.5, 0, 0.5],
	inset: [0.5, 0, 0.5],
};

const ONE_LINE = [1];

/** The lines and gaps in turn, from the outside in, that a border of a style such as double is drawn with, in widths of one line. */
export function borderParts(style: string): readonly number[] {
	return PARTS[style] ?? ONE_LINE;
}

/** How wide all of a border of a style is, in widths of one line. */
export function borderThickness(style: string): number {
	return borderParts(style).reduce((total, part) => total + part, 0);
}
