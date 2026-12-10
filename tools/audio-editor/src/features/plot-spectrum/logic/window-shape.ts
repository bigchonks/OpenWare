const COSINE_SUMS: Readonly<Record<string, number[]>> = {
	"rectangular-window": [1],
	"hamming-window": [0.54, 0.46],
	"hann-window": [0.5, 0.5],
	"blackman-window": [0.42, 0.5, 0.08],
	"blackman-harris-window": [0.35875, 0.48829, 0.14128, 0.01168],
};
const GAUSSIANS: Readonly<Record<string, number>> = {
	"gaussian-a-2-5-window": 2.5,
	"gaussian-a-3-5-window": 3.5,
	"gaussian-a-4-5-window": 4.5,
};

function shapeAt(name: string, x: number): number {
	const sums = COSINE_SUMS[name];
	if (sums)
		return sums.reduce((total, a, k) => total + (-1) ** k * a * Math.cos(2 * Math.PI * k * x), 0);
	if (name === "bartlett-window") return 1 - Math.abs(2 * x - 1);
	if (name === "welch-window") return 4 * x * (1 - x);
	const a = GAUSSIANS[name];
	if (a === undefined) throw new Error(`${name} is not a window function.`);
	return Math.exp(-0.5 * a * a * (x - 0.5) ** 2);
}

/** The `size` weights of window `name`, as its option reads. */
export function windowShape(name: string, size: number): Float64Array {
	return new Float64Array(size).map((_, i) => shapeAt(name, i / size));
}
