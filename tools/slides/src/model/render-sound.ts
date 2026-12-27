/** A tone or noise that is part of a sound. */
export interface SoundLayer {
	/** Its kind: noise is low below its pitch, and hiss is high above it. */
	readonly wave: "sine" | "square" | "saw" | "noise" | "hiss";
	/** When it starts and how long it lasts, in seconds. */
	readonly at: number;
	readonly length: number;
	/** Its pitch at its start and at its end, in hertz. */
	readonly pitch: readonly [from: number, to: number];
	/** How loud it is beside the other layers, 1 when left out. */
	readonly loudness?: number;
	/** How long it takes to become loud, in seconds, and how fast it fades then: by the factor e, this often in a second. */
	readonly attack?: number;
	readonly decay?: number;
}

/** How many samples make a second of a sound. */
export const SAMPLE_RATE = 22_050;

/** The loudest sample of a finished sound, which leaves room to whatever plays it. */
const PEAK = 0.8;

/** How long the start and the end of a layer take at least, in seconds, so that they do not crack. */
const SOFT_EDGE = 0.003;

/** Numbers from -1 to 1 that sound random, and are the same ones for the same `seed`. */
function noiseSource(seed: number): () => number {
	let state = seed;
	return () => {
		state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
		return state / 2 ** 31 - 1;
	};
}

/** How a layer swings at a moment, given the turns its pitch has made so far and that pitch. */
type Oscillator = (turns: number, pitch: number) => number;

/** Noise through a filter that passes what is below its pitch, or with `isHigh` what is above. */
function filteredNoise(seed: number, isHigh: boolean): Oscillator {
	const next = noiseSource(seed);
	let low = 0;
	return (_, pitch) => {
		const sample = next();
		low += (1 - Math.exp((-2 * Math.PI * pitch) / SAMPLE_RATE)) * (sample - low);
		return isHigh ? sample - low : low;
	};
}

function oscillatorOf(wave: SoundLayer["wave"], seed: number): Oscillator {
	switch (wave) {
		case "sine":
			return (turns) => Math.sin(2 * Math.PI * turns);
		case "square":
			return (turns) => (turns % 1 < 0.5 ? 1 : -1);
		case "saw":
			return (turns) => 2 * (turns % 1) - 1;
		default:
			return filteredNoise(seed, wave === "hiss");
	}
}

/** How loud a layer is `time` seconds after its start. */
function loudnessAt(
	{ length, loudness = 1, attack = 0, decay = 0 }: SoundLayer,
	time: number,
): number {
	const rise = Math.min(1, time / Math.max(attack, SOFT_EDGE));
	const end = Math.min(1, (length - time) / SOFT_EDGE);
	return loudness * rise * end * Math.exp(-decay * time);
}

/** Adds a layer to the samples of its sound. */
function addLayer(samples: Float32Array, layer: SoundLayer, seed: number): void {
	const swing = oscillatorOf(layer.wave, seed);
	const [from, to] = layer.pitch;
	const start = Math.round(layer.at * SAMPLE_RATE);
	const count = Math.floor(layer.length * SAMPLE_RATE);
	let turns = 0;
	for (let index = 0; index < count; index += 1) {
		const time = index / SAMPLE_RATE;
		const pitch = from * (to / from) ** (time / layer.length);
		turns += pitch / SAMPLE_RATE;
		const place = start + index;
		samples[place] = (samples[place] ?? 0) + loudnessAt(layer, time) * swing(turns, pitch);
	}
}

/** The samples of a sound made of layers, from -1 to 1. */
export function renderSound(layers: readonly SoundLayer[]): Float32Array {
	const length = Math.max(...layers.map((layer) => layer.at + layer.length));
	const samples = new Float32Array(Math.ceil(length * SAMPLE_RATE) + 1);
	for (const [index, layer] of layers.entries()) addLayer(samples, layer, index + 1);
	const peak = samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0);
	return samples.map((sample) => (sample * PEAK) / peak);
}
