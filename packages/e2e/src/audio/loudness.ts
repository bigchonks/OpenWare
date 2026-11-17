import type { Audio } from "./decode.ts";

type Biquad = [b0: number, b1: number, b2: number, a1: number, a2: number];

/** The two K-weighting stages of ITU-R BS.1770, designed for any sample rate. */
function kWeighting(rate: number): [Biquad, Biquad] {
	let k = Math.tan((Math.PI * 1681.974450955533) / rate);
	const q = 0.7071752369554196;
	const vh = 10 ** (3.999843853973347 / 20);
	const vb = vh ** 0.4996667741545416;
	let a0 = 1 + k / q + k * k;
	const shelf: Biquad = [
		(vh + (vb * k) / q + k * k) / a0,
		(2 * (k * k - vh)) / a0,
		(vh - (vb * k) / q + k * k) / a0,
		(2 * (k * k - 1)) / a0,
		(1 - k / q + k * k) / a0,
	];
	k = Math.tan((Math.PI * 38.13547087602444) / rate);
	const q2 = 0.5003270373238773;
	a0 = 1 + k / q2 + k * k;
	const highPass: Biquad = [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q2 + k * k) / a0];
	return [shelf, highPass];
}

function filter(data: Float32Array, [b0, b1, b2, a1, a2]: Biquad): Float64Array {
	const out = new Float64Array(data.length);
	let [x1, x2, y1, y2] = [0, 0, 0, 0];
	for (let i = 0; i < data.length; i++) {
		const x = data[i] as number;
		const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
		[x2, x1, y2, y1] = [x1, x, y1, y];
		out[i] = y;
	}
	return out;
}

/**
 * Integrated loudness in LUFS as EBU R 128 measures it (BS.1770 gating). A mono file counts as
 * dual-mono, both channels at full weight, when `dualMono` is true.
 */
export function integratedLoudness(audio: Audio, dualMono = true): number {
	const step = Math.round(0.1 * audio.sampleRate);
	if (step < 1) throw new Error(`loudness cannot be measured at ${audio.sampleRate} Hz`);
	const [shelf, highPass] = kWeighting(audio.sampleRate);
	const weighted = audio.channels.map((data) =>
		filter(Float32Array.from(filter(data, shelf)), highPass),
	);
	const weight = audio.channels.length === 1 && dualMono ? 2 : 1;
	const block = Math.round(0.4 * audio.sampleRate);
	const powers: number[] = [];
	for (let start = 0; start + block <= (weighted[0]?.length ?? 0); start += step) {
		let power = 0;
		for (const channel of weighted) {
			let sum = 0;
			for (let i = start; i < start + block; i++) sum += (channel[i] as number) ** 2;
			power += (weight * sum) / block;
		}
		powers.push(power);
	}
	const loudness = (power: number) => -0.691 + 10 * Math.log10(power);
	const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
	const absolute = powers.filter((power) => loudness(power) > -70);
	const relative = loudness(mean(absolute)) - 10;
	return loudness(mean(absolute.filter((power) => loudness(power) > relative)));
}
