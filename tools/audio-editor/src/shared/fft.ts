/** `index` with the order of its lowest `bits` bits reversed. */
function reversed(index: number, bits: number): number {
	let out = 0;
	for (let bit = 0; bit < bits; bit++) out = (out << 1) | ((index >> bit) & 1);
	return out;
}

/** Puts `re` and `im` in bit-reversed order for the transform. */
function reorder(re: Float64Array, im: Float64Array): void {
	for (let i = 0; i < re.length; i++) {
		const j = reversed(i, Math.log2(re.length));
		if (i < j) {
			[re[i], re[j]] = [re[j] ?? 0, re[i] ?? 0];
			[im[i], im[j]] = [im[j] ?? 0, im[i] ?? 0];
		}
	}
}

/** The cosines and sines of the turns a transform of each size uses, worked out once per size. */
const TURNS = new Map<number, Float64Array[]>();
function turns(size: number): Float64Array[] {
	const known = TURNS.get(size);
	if (known !== undefined) return known;
	const angles = Array.from({ length: size / 2 }, (_, k) => (-2 * Math.PI * k) / size);
	const table = [Float64Array.from(angles, Math.cos), Float64Array.from(angles, Math.sin)];
	TURNS.set(size, table);
	return table;
}

/** Combines values at `a` and `b` turned by the angle whose cosine and sine are `cos` and `sin`: one transform step. */
function butterfly(
	re: Float64Array,
	im: Float64Array,
	[a, b]: [number, number],
	[cos, sin]: [number, number],
) {
	const [x, y] = [re[b] ?? 0, im[b] ?? 0];
	const [turnedX, turnedY] = [x * cos - y * sin, x * sin + y * cos];
	[re[b], im[b]] = [(re[a] ?? 0) - turnedX, (im[a] ?? 0) - turnedY];
	[re[a], im[a]] = [(re[a] ?? 0) + turnedX, (im[a] ?? 0) + turnedY];
}

/** One pass of the transform: each value is combined with the one `half` along in its block of twice that, turned by the table of `turns` for the size, backwards when `sign` is -1. */
function pass(re: Float64Array, im: Float64Array, half: number, sign: number) {
	const [cosines = new Float64Array(), sines = new Float64Array()] = turns(re.length);
	const step = re.length / (2 * half);
	for (let start = 0; start < re.length; start += 2 * half) {
		for (let k = 0; k < half; k++) {
			const turn: [number, number] = [cosines[k * step] ?? 1, sign * (sines[k * step] ?? 0)];
			butterfly(re, im, [start + k, start + k + half], turn);
		}
	}
}

/** Transforms `re` and `im` (power-of-2 length) in place to their spectrum, or back when `inverse`. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
	reorder(re, im);
	for (let half = 1; half < re.length; half *= 2) pass(re, im, half, inverse ? -1 : 1);
}
