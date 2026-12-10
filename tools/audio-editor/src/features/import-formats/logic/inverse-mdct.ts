import { mixedRadixFft } from "../../../shared/mixed-radix-fft.ts";

/** The cosines and sines of a DCT-IV's twiddles for k below n/2: before the FFT e^(-iπ(4k + 1)/(4n)), after it e^(-iπk/n). */
interface Twiddles {
	before: [Float64Array, Float64Array];
	after: [Float64Array, Float64Array];
}

const TWIDDLES = new Map<number, Twiddles>();

const turns = (angles: number[]): [Float64Array, Float64Array] => [
	Float64Array.from(angles, Math.cos),
	Float64Array.from(angles, Math.sin),
];

function twiddles(n: number): Twiddles {
	const known = TWIDDLES.get(n);
	if (known !== undefined) return known;
	const k = Array.from({ length: n / 2 }, (_, i) => i);
	const table = {
		before: turns(k.map((i) => (-Math.PI * (4 * i + 1)) / (4 * n))),
		after: turns(k.map((i) => (-Math.PI * i) / n)),
	};
	TWIDDLES.set(n, table);
	return table;
}

/** The DCT-IV of `x`, Σ x[k] cos(π/n (j + ½)(k + ½)), by a complex FFT of half its length. */
function dct4(x: Float64Array): Float64Array {
	const n = x.length;
	const half = n / 2;
	const { before, after } = twiddles(n);
	const re = new Float64Array(half);
	const im = new Float64Array(half);
	for (let k = 0; k < half; k++) {
		const [a = 0, b = 0, c = 1, s = 0] = [x[2 * k], x[n - 1 - 2 * k], before[0][k], before[1][k]];
		re[k] = a * c - b * s;
		im[k] = a * s + b * c;
	}
	mixedRadixFft(re, im);
	const out = new Float64Array(n);
	for (let m = 0; m < half; m++) {
		const [a = 0, b = 0, c = 1, s = 0] = [re[m], im[m], after[0][m], after[1][m]];
		out[2 * m] = a * c - b * s;
		out[n - 1 - 2 * m] = -(a * s + b * c);
	}
	return out;
}

/**
 * The inverse MDCT of `n` coefficients: 2n samples Σ X[k] cos(π/n (j + ½ + n/2)(k + ½)), unwindowed,
 * unfolded from the DCT-IV of the coefficients. `n` is even, a power of two times a small odd number.
 */
export function inverseMdct(coefficients: Float64Array): Float64Array {
	const n = coefficients.length;
	const u = dct4(coefficients);
	const out = new Float64Array(2 * n);
	const quarter = n / 2;
	for (let j = 0; j < quarter; j++) out[j] = u[j + quarter] ?? 0;
	for (let j = quarter; j < 3 * quarter; j++) out[j] = -(u[3 * quarter - 1 - j] ?? 0);
	for (let j = 3 * quarter; j < 2 * n; j++) out[j] = -(u[j - 3 * quarter] ?? 0);
	return out;
}
