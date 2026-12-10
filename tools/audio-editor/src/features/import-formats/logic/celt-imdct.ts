import { celtMode } from "../../../shared/celt-mode.ts";
import { mixedRadixFft } from "../../../shared/mixed-radix-fft.ts";

/** The pre- and post-rotation of each MDCT size: cos(2π(i + 1/8)/n) for i below n/2. */
const TRIG = new Map<number, Float64Array>();
function trig(n: number): Float64Array {
	const known = TRIG.get(n);
	if (known !== undefined) return known;
	const table = Float64Array.from({ length: n / 2 }, (_, i) =>
		Math.cos((2 * Math.PI * (i + 0.125)) / n),
	);
	TRIG.set(n, table);
	return table;
}

/** The coefficients turned by the pre-rotation into the complex input of the FFT, real and imaginary swapped. */
function rotateIn(coefficients: Float64Array, t: Float64Array): [Float64Array, Float64Array] {
	const half = coefficients.length;
	const quarter = half / 2;
	const re = new Float64Array(quarter);
	const im = new Float64Array(quarter);
	for (let i = 0; i < quarter; i++) {
		const [x1 = 0, x2 = 0, c = 0, s = 0] = [
			coefficients[2 * i],
			coefficients[half - 1 - 2 * i],
			t[i],
			t[quarter + i],
		];
		im[i] = x2 * c + x1 * s;
		re[i] = x1 * c - x2 * s;
	}
	return [re, im];
}

/** Writes the FFT's output, post-rotated, into `out` from `at`, from both ends of the block at once. */
function rotateOut([re, im]: Float64Array[], t: Float64Array, out: Float64Array, at: number): void {
	const quarter = re?.length ?? 0;
	const half = 2 * quarter;
	for (let k = 0; k < quarter; k++) {
		const [r = 0, i = 0, c = 0, s = 0] = [im?.[k], re?.[k], t[k], t[quarter + k]];
		out[at + 2 * k] = r * c + i * s;
		out[at + half - 1 - 2 * k] = r * s - i * c;
	}
}

/** Mixes the window's overlap at `at` with what the block before left there, so their aliasing cancels. */
function mirror(out: Float64Array, at: number): void {
	const { overlap, window } = celtMode();
	for (let i = 0; i < overlap / 2; i++) {
		const [x1 = 0, x2 = 0] = [out[at + overlap - 1 - i], out[at + i]];
		const [w1 = 0, w2 = 0] = [window[i], window[overlap - 1 - i]];
		out[at + i] = w2 * x2 - w1 * x1;
		out[at + overlap - 1 - i] = w1 * x2 + w2 * x1;
	}
}

/**
 * The inverse MDCT of one block's coefficients into `out` from `at`, overlapped with the block
 * before by the low-overlap window, as libopus's clt_mdct_backward does: `out` holds half the
 * overlap of the last block's samples at `at`, and gets this block's up to half the overlap past it.
 */
export function celtImdct(coefficients: Float64Array, out: Float64Array, at: number): void {
	const { overlap } = celtMode();
	const t = trig(2 * coefficients.length);
	const parts = rotateIn(coefficients, t);
	mixedRadixFft(parts[0], parts[1]);
	rotateOut(parts, t, out, at + overlap / 2);
	mirror(out, at);
}
