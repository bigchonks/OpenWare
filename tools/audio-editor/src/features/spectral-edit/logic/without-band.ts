import { fft } from "../../../shared/fft.ts";

/** The transform's length, about 0.19 s at 44.1 kHz: fine enough in frequency to part 100 Hz from 50 Hz. */
const SIZE = 8192;
const HOP = SIZE / 4;
const HANN = Float64Array.from(
	{ length: SIZE },
	(_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE),
);
/** The sum of the squared windows over every sample, which Hann windows a quarter apart keep at 1.5. */
const OVERLAP = 1.5;

/** Adds the frame `re`, back from the transform and starting at `from`, windowed again, into `out`. */
function addFrame(out: Float32Array, re: Float64Array, from: number) {
	const scale = SIZE * OVERLAP;
	HANN.forEach((weight, i) => {
		if (from + i >= 0 && from + i < out.length)
			out[from + i] = (out[from + i] ?? 0) + (weight * (re[i] ?? 0)) / scale;
	});
}

/** `samples` at `rate` with the frequencies from `low` to `high` Hz taken out, window by window; where nothing is taken out the samples come back as they were. */
export function withoutBand(samples: Float32Array, rate: number, [low = 0, high = 0]: number[]) {
	const out = new Float32Array(samples.length);
	const first = Math.max(0, Math.ceil((low * SIZE) / rate));
	const last = Math.min(SIZE / 2, Math.floor((high * SIZE) / rate));
	for (let from = HOP - SIZE; from < samples.length; from += HOP) {
		const [re, im] = [
			HANN.map((weight, i) => weight * (samples[from + i] ?? 0)),
			new Float64Array(SIZE),
		];
		fft(re, im);
		for (let k = first; k <= last; k++)
			[re[k], im[k], re[(SIZE - k) % SIZE], im[(SIZE - k) % SIZE]] = [0, 0, 0, 0];
		fft(re, im, true);
		addFrame(out, re, from);
	}
	return out;
}
