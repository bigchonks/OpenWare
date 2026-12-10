import { fft } from "./fft.ts";

/** The cosines and sines of -2πm/n for m from 0 to n - 1, worked out once per length. */
const TURNS = new Map<number, [Float64Array, Float64Array]>();
function turns(n: number): [Float64Array, Float64Array] {
	const known = TURNS.get(n);
	if (known !== undefined) return known;
	const angles = Array.from({ length: n }, (_, m) => (-2 * Math.PI * m) / n);
	const table: [Float64Array, Float64Array] = [
		Float64Array.from(angles, Math.cos),
		Float64Array.from(angles, Math.sin),
	];
	TURNS.set(n, table);
	return table;
}

/** The sub-transforms of a length p·q transform: re and im of each of the q interleaved sub-sequences. */
interface Parts {
	re: Float64Array[];
	im: Float64Array[];
}

/** Turns `value` (re, im) by the m-th of the length's turns. */
function turned(re: number, im: number, m: number, table: [Float64Array, Float64Array]) {
	const [cosines, sines] = table;
	const [c, s] = [cosines[m] ?? 1, sines[m] ?? 0];
	return [re * c - im * s, re * s + im * c];
}

/** The q-point DFT of the k1-th value of each sub-transform, written to bins k1, k1 + p, … of `out`. */
function oddDft(parts: Parts, k1: number, out: [Float64Array, Float64Array]): void {
	const q = parts.re.length;
	const p = parts.re[0]?.length ?? 0;
	const table = turns(p * q);
	for (let k2 = 0; k2 < q; k2++) {
		let [sumRe, sumIm] = [0, 0];
		for (let n2 = 0; n2 < q; n2++) {
			const [re, im] = turned(
				parts.re[n2]?.[k1] ?? 0,
				parts.im[n2]?.[k1] ?? 0,
				p * ((n2 * k2) % q),
				table,
			);
			sumRe += re ?? 0;
			sumIm += im ?? 0;
		}
		out[0][k1 + p * k2] = sumRe;
		out[1][k1 + p * k2] = sumIm;
	}
}

/** The radix-2 transform of the sub-sequence n2, q·n1 + n2 for each n1, turned by W^(n2·k1). */
function subTransform(re: Float64Array, im: Float64Array, n2: number, p: number) {
	const n = re.length;
	const q = n / p;
	const subRe = Float64Array.from({ length: p }, (_, n1) => re[q * n1 + n2] ?? 0);
	const subIm = Float64Array.from({ length: p }, (_, n1) => im[q * n1 + n2] ?? 0);
	fft(subRe, subIm);
	const table = turns(n);
	for (let k1 = 0; k1 < p; k1++) {
		const [x = 0, y = 0] = turned(subRe[k1] ?? 0, subIm[k1] ?? 0, (n2 * k1) % n, table);
		subRe[k1] = x;
		subIm[k1] = y;
	}
	return [subRe, subIm] as const;
}

/**
 * Transforms `re` and `im` in place to their spectrum, for any length that is a power of two times
 * a small odd number, such as 480: radix-2 transforms of the interleaved sub-sequences, turned and
 * combined by direct DFTs of the odd factor (Cooley–Tukey with n = q·n1 + n2, k = k1 + p·k2).
 */
export function mixedRadixFft(re: Float64Array, im: Float64Array): void {
	const p = re.length & -re.length;
	const parts: Parts = { re: [], im: [] };
	for (let n2 = 0; n2 < re.length / p; n2++) {
		const [subRe, subIm] = subTransform(re, im, n2, p);
		parts.re.push(subRe);
		parts.im.push(subIm);
	}
	for (let k1 = 0; k1 < p; k1++) oddDft(parts, k1, [re, im]);
}
