/** How many times wider and higher the slides become. */
export interface SizeChange {
	readonly across: number;
	readonly down: number;
}

/** The answer to Scale Content: the larger of the two ratios, or the smaller one. */
export type Fit = "maximise" | "ensure-fit";

/** How far the two ratios may be apart while the slide keeps its shape. Sizes typed in centimetres are off by a little. */
const SAME_SHAPE = 0.001;

/** How many times larger the content of the slides becomes, or undefined where a person has to answer Scale Content first. */
export function contentScale(
	{ across, down }: SizeChange,
	fit: Fit | undefined,
): number | undefined {
	const [smaller, larger] = [Math.min(across, down), Math.max(across, down)];
	if (larger / smaller - 1 < SAME_SHAPE) return smaller;
	if (fit === undefined) return undefined;
	return fit === "maximise" ? larger : smaller;
}
