import { celtMode } from "../../../shared/celt-mode.ts";
import { mixedRadixFft } from "../../../shared/mixed-radix-fft.ts";

/** The pre- and post-rotation of the MDCT of 2 × 960 samples: cos(2π(i + 1/8)/1920). */
const TRIG = Float64Array.from({ length: celtMode().frame }, (_, i) =>
	Math.cos((2 * Math.PI * (i + 0.125)) / (2 * celtMode().frame)),
);

/**
 * Folds the windowed input of one frame into the 480 complex values the FFT takes, as libopus's
 * clt_mdct_forward does: only the overlaps at both ends are windowed, the middle passes as it is.
 */
function fold(input: Float64Array): Float64Array {
	const { frame, overlap, window } = celtMode();
	const quarter = frame / 2;
	const edge = (overlap + 3) >> 2;
	const folded = new Float64Array(frame);
	const x = (i: number) => input[i] ?? 0;
	const w = (i: number) => window[i] ?? 0;
	let [front, back] = [overlap >> 1, frame - 1 + (overlap >> 1)];
	for (let i = 0; i < quarter; i++, front += 2, back -= 2) {
		if (i < edge) {
			const [up, down] = [(overlap >> 1) + 2 * i, (overlap >> 1) - 1 - 2 * i];
			folded[2 * i] = x(front + frame) * w(down) + x(back) * w(up);
			folded[2 * i + 1] = x(front) * w(up) - x(back - frame) * w(down);
		} else if (i < quarter - edge) {
			folded[2 * i] = x(back);
			folded[2 * i + 1] = x(front);
		} else {
			const [up, down] = [2 * (i - quarter + edge), overlap - 1 - 2 * (i - quarter + edge)];
			folded[2 * i] = -x(front - frame) * w(up) + x(back) * w(down);
			folded[2 * i + 1] = x(front) * w(down) + x(back + frame) * w(up);
		}
	}
	return folded;
}

/** The folded values turned by the pre-rotation into the complex input of the FFT, scaled by 1/480. */
function rotateIn(folded: Float64Array): [Float64Array, Float64Array] {
	const quarter = folded.length / 2;
	const re = new Float64Array(quarter);
	const im = new Float64Array(quarter);
	for (let j = 0; j < quarter; j++) {
		const [c = 0, s = 0] = [TRIG[j], TRIG[quarter + j]];
		const [a = 0, b = 0] = [folded[2 * j], folded[2 * j + 1]];
		re[j] = (a * c - b * s) / quarter;
		im[j] = (b * c + a * s) / quarter;
	}
	return [re, im];
}

/** The FFT's output turned by the post-rotation into the coefficients, interleaved from both ends. */
function rotateOut(re: Float64Array, im: Float64Array): Float64Array {
	const quarter = re.length;
	const out = new Float64Array(2 * quarter);
	for (let j = 0; j < quarter; j++) {
		const [c = 0, s = 0] = [TRIG[j], TRIG[quarter + j]];
		const [x = 0, y = 0] = [re[j], im[j]];
		out[2 * j] = y * s - x * c;
		out[out.length - 1 - 2 * j] = x * s + y * c;
	}
	return out;
}

/**
 * The 960 MDCT coefficients of a frame of 960 + 120 samples, the window overlapping 120 samples at
 * each end, scaled as libopus's float build scales them.
 */
export function mdctForward(input: Float64Array): Float64Array {
	const [re, im] = rotateIn(fold(input));
	mixedRadixFft(re, im);
	return rotateOut(re, im);
}
