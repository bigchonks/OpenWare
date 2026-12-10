import type { Args } from "../../model/command.ts";
import { resizingCommand } from "../../model/generator.ts";
import { isAudio, project } from "../../model/project.ts";
import { fft } from "../../shared/fft.ts";

const SHAPE = 0.853553390593;
const FADE = 100;

function seeded(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface Stretch {
	pool: Float64Array;
	last: Float64Array;
	random: () => number;
	size: number;
	gain: number;
}

function smeared({ pool, random }: Stretch): Float64Array {
	const n = pool.length;
	const re = pool.map((x, i) => x * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)));
	const im = new Float64Array(n);
	fft(re, im);
	for (let i = 1; i < n / 2; i++) {
		const [magnitude, phase] = [Math.hypot(re[i] ?? 0, im[i] ?? 0), 2 * Math.PI * random()];
		[re[i], re[n - i]] = [magnitude * Math.cos(phase), magnitude * Math.cos(phase)];
		[im[i], im[n - i]] = [magnitude * Math.sin(phase), -magnitude * Math.sin(phase)];
	}
	[re[0], im[0], re[n / 2], im[n / 2]] = [0, 0, 0, 0];
	fft(re, im, true);
	return re.map((x) => x / n);
}

/** Reads `count` samples at `from` into the pool, then makes the next cross-faded frame. */
function frame(
	stretch: Stretch,
	input: Float32Array,
	[from, count]: [number, number],
): Float32Array {
	const { pool, size } = stretch;
	pool.copyWithin(0, count);
	pool.fill(0, pool.length - count);
	pool.set(input.subarray(from, from + count), pool.length - count);
	const smear = smeared(stretch);
	const out = new Float32Array(size).map((_, i) => {
		const a = 0.5 + 0.5 * Math.cos((i * Math.PI) / size);
		const blended = (smear[i + size] ?? 0) * (1 - a) + (stretch.last[i] ?? 0) * a;
		return blended * (SHAPE - (1 - SHAPE) * Math.cos((2 * i * Math.PI) / size)) * stretch.gain;
	});
	stretch.last = smear;
	return out;
}

function blendEnds(out: Float32Array, input: Float32Array, size: number): void {
	const fade = Math.min(FADE, size - 1);
	for (let i = 0; i < fade; i++) {
		const share = i / fade;
		out[i] = (out[i] ?? 0) * share + (1 - share) * (input[i] ?? 0);
		const end = out.length - 1 - i;
		out[end] = (out[end] ?? 0) * share + (1 - share) * (input[input.length - 1 - i] ?? 0);
	}
}

/** Stretches a channel about `amount` times: frames of 2 x `size` read further apart than written, random phases. Needs over two frames. */
function paulstretch(input: Float32Array, amount: number, size: number): Float32Array {
	const reach = (input.length - 2 * size) / input.length;
	const rap = 1 + (Math.max(1, amount) - 1) / reach;
	const stretch = {
		...{ pool: new Float64Array(2 * size), last: new Float64Array(2 * size) },
		...{ random: seeded(input.length), size, gain: 2 },
	};
	frame(stretch, input, [0, 2 * size]);
	const frames = [frame(stretch, input, [0, 0])];
	let [read, owed] = [2 * size, 0];
	while (read < input.length) {
		owed += size / rap;
		const count = Math.min(Math.floor(owed), 2 * size);
		owed -= count;
		frames.push(frame(stretch, input, [read, count]));
		read += count;
	}
	const out = new Float32Array(frames.length * size);
	for (const [i, each] of frames.entries()) out.set(each, i * size);
	blendEnds(out, input, size);
	return out;
}

function stretchBufferSize(resolution: number, rate: number): number {
	const half = 2 ** Math.round(Math.log2((rate * resolution) / 2));
	return Math.max(2 * half, 128);
}

const selectedRate = () =>
	project.tracks.find((track) => track.selected && isAudio(track))?.sampleRate ?? project.rate;

function tooShort({ timeResolution }: Args): string | undefined {
	const rate = selectedRate();
	const length = Math.round((project.selection.end - project.selection.start) * rate);
	const size = stretchBufferSize(Number(timeResolution), rate);
	if (length >= 2 * size + 1) return undefined;
	const longest = 2 ** (Math.floor(Math.log2(Math.max(1, length))) + 0.5) / rate;
	const shortest = Math.ceil(((2 * size + 1) / rate) * 10) / 10;
	return `Audio selection too short to stretch. Try increasing the selection to at least ${shortest.toFixed(1)} seconds, or reducing the Time Resolution to less than ${(Math.floor(longest * 10) / 10).toFixed(1)} seconds.`;
}

/** The longest audio a stretch may make, in seconds. */
const LONGEST = 3600;

/** Why stretching the selection would make more than `LONGEST` seconds of audio, if it would. */
function tooLong({ stretchFactor }: Args): string | undefined {
	const seconds = (project.selection.end - project.selection.start) * Number(stretchFactor);
	if (seconds <= LONGEST) return undefined;
	return `A Stretch Factor of ${stretchFactor} would make more than an hour of audio.`;
}

export const paulstretchCommand = resizingCommand({
	id: "effect.paulstretch",
	name: "Paulstretch",
	fields: [
		{ arg: "stretchFactor", label: "Stretch Factor", min: 1, step: 0.1 },
		{ arg: "timeResolution", label: "Time Resolution (seconds)", min: 0.01, step: 0.01 },
	],
	defaults: { stretchFactor: 10, timeResolution: 0.25 },
	refusal: (settings) =>
		Number(settings.stretchFactor) >= 1 && Number(settings.timeResolution) >= 0.01
			? (tooShort(settings) ?? tooLong(settings))
			: "Choose a Stretch Factor of 1 or more and a Time Resolution of 0.01 seconds or more.",
	process: (channels, { stretchFactor, timeResolution }, rate) => {
		const size = stretchBufferSize(Number(timeResolution), rate);
		return channels.map((samples) => paulstretch(samples, Number(stretchFactor), size));
	},
});
