/** A window made of cosine terms with the weights `terms`, as `x` runs from -1 to 1. */
const cosines =
	(...terms: number[]) =>
	(x: number) =>
		terms.reduce((sum, term, k) => sum + (-1) ** k * term * Math.cos(Math.PI * k * (x + 1)), 0);

/** Each window type's weight at `x`, from -1 at its first sample to 1 at its last. */
const SHAPES: Record<string, (x: number) => number> = {
	rectangular: () => 1,
	bartlett: (x) => 1 - Math.abs(x),
	hamming: cosines(0.54, 0.46),
	hann: cosines(0.5, 0.5),
	blackman: cosines(0.42, 0.5, 0.08),
	"blackman-harris": cosines(0.35875, 0.48829, 0.14128, 0.01168),
	welch: (x) => 1 - x * x,
};

/** The weights over `size` samples of the window that Window type names `type`; Hann for a type it does not know. */
export function windowShape(type: string, size: number): Float64Array {
	const shape = SHAPES[type] ?? cosines(0.5, 0.5);
	const middle = (size - 1) / 2 || 1;
	return new Float64Array(size).map((_, i) => shape(i / middle - 1));
}
