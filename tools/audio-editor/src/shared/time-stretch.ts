/** The frames overlapped by default, in samples; half a frame apart in the output, each placed within a quarter frame of its time where it best continues the last. */
const FRAME = 2048;
/** A Hann window `frame` samples long, whose halves add up to 1 at half a frame apart. */
const hann = (frame: number) =>
	Float32Array.from({ length: frame }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frame));

/** How alike the `hop` samples of `samples` starting at `a` and `b` are. */
function likeness(samples: Float32Array, a: number, b: number, hop: number): number {
	let sum = 0;
	for (let i = 0; i < hop; i++) sum += (samples[a + i] ?? 0) * (samples[b + i] ?? 0);
	return sum;
}

/** Where within half a hop of `nominal` a frame starts that best continues the audio from `natural`, `nominal` itself on a tie. */
function bestStart(samples: Float32Array, natural: number, nominal: number, hop: number): number {
	let [best, most] = [nominal, likeness(samples, natural, nominal, hop)];
	for (let start = Math.max(0, nominal - hop / 2); start <= nominal + hop / 2; start++) {
		const score = likeness(samples, natural, start, hop);
		if (score > most) [best, most] = [start, score];
	}
	return best;
}

/** `samples` stretched to `length` samples keeping their pitch, by overlapping frames of `frame` samples where they match best (WSOLA). */
function overlapped(samples: Float32Array, length: number, frame: number): Float32Array {
	const [out, weight] = [new Float32Array(length + frame), new Float32Array(length + frame)];
	const window = hann(frame);
	const hop = frame / 2;
	let from = 0;
	for (let at = 0; at < length; at += hop) {
		window.forEach((w, i) => {
			out[at + i] = (out[at + i] ?? 0) + (samples[from + i] ?? 0) * w;
			weight[at + i] = (weight[at + i] ?? 0) + w;
		});
		from = bestStart(samples, from + hop, Math.round(((at + hop) * samples.length) / length), hop);
	}
	return out.subarray(0, length).map((sum, i) => sum / (weight[i] || 1));
}

/** `samples` made `length` samples long with their pitch raised by the factor `pitch`, below 1 to lower it, by stretching them in frames of `frame` samples and then reading them faster. */
export function timeStretch(
	samples: Float32Array,
	length: number,
	pitch = 1,
	frame = FRAME,
): Float32Array {
	const stretched = overlapped(samples, Math.round(length * pitch), frame);
	if (pitch === 1) return stretched;
	const read = (at: number, below = Math.floor(at)) =>
		(stretched[below] ?? 0) * (1 - at + below) + (stretched[below + 1] ?? 0) * (at - below);
	return Float32Array.from({ length }, (_, i) => read(i * pitch));
}
