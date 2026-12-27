import { renderSound, SAMPLE_RATE, type SoundLayer } from "./render-sound.ts";
import { waveFile } from "./wave-file.ts";

/** Layers that follow each other, `count` of them, each made by `layerOf` from its number, from 0. */
function series(count: number, layerOf: (index: number) => SoundLayer): SoundLayer[] {
	return Array.from({ length: count }, (_, index) => layerOf(index));
}

/** A share from 0 to 1 that spreads evenly, though in no order one hears, as its number goes up. */
function scattered(index: number): number {
	return (index * 0.618_034) % 1;
}

/** A tone that rings out, as a bell does, with the overtones that make it one. */
function bell(at: number, pitch: number, length: number): SoundLayer[] {
	const overtones = [1, 2.76, 5.4];
	return overtones.map((factor, index) => ({
		wave: "sine",
		at,
		length: length / (index + 1),
		pitch: [pitch * factor, pitch * factor],
		loudness: 0.6 / (index + 1),
		decay: (3 + 3 * index) / length,
	}));
}

/** The short crack of something hard. */
function crack(at: number, pitch: number, loudness = 1): SoundLayer {
	return { wave: "hiss", at, length: 0.04, pitch: [pitch, pitch], loudness, decay: 90 };
}

/** What each of the tool's sounds is made of. */
const SOUNDS = {
	Applause: series(260, (index) => {
		const at = scattered(index) * 2.4;
		const swell = Math.min(1, at / 0.4, (2.5 - at) / 0.9);
		return crack(at, 700 + 900 * scattered(index * 7), swell * (0.5 + scattered(index * 3) / 2));
	}),
	Bomb: [
		{ wave: "sine", at: 0, length: 0.9, pitch: [1500, 350], loudness: 0.35, attack: 0.1 },
		{ wave: "noise", at: 0.9, length: 1.5, pitch: [1800, 60], loudness: 2, decay: 2.5 },
		{ wave: "sine", at: 0.9, length: 1.2, pitch: [90, 32], decay: 2.5 },
	],
	Breeze: [
		{ wave: "noise", at: 0, length: 1.4, pitch: [300, 900], attack: 0.9, decay: 0.8 },
		{ wave: "noise", at: 0.8, length: 1.4, pitch: [900, 250], attack: 0.4, decay: 2.2 },
	],
	Camera: [
		crack(0, 2500),
		{ wave: "saw", at: 0.03, length: 0.09, pitch: [180, 240], loudness: 0.12 },
		crack(0.12, 1600, 0.8),
	],
	"Cash Register": [
		crack(0, 1500),
		crack(0.08, 1200, 0.8),
		...bell(0.16, 2093, 1),
		{ wave: "noise", at: 0.2, length: 0.3, pitch: [900, 500], loudness: 0.5, attack: 0.05 },
		crack(0.5, 800, 0.7),
	],
	Chime: [...bell(0, 1319, 1.2), ...bell(0.3, 1047, 1.5)],
	Click: [
		crack(0, 2000),
		{ wave: "sine", at: 0, length: 0.05, pitch: [1800, 900], loudness: 0.7, decay: 80 },
	],
	Coin: [
		{ wave: "square", at: 0, length: 0.08, pitch: [988, 988], loudness: 0.5 },
		{ wave: "square", at: 0.08, length: 0.6, pitch: [1319, 1319], loudness: 0.5, decay: 6 },
	],
	"Drum Roll": [
		...series(48, (index): SoundLayer => {
			const loudness = 0.3 + (0.5 * index) / 48;
			const at = index * 0.036;
			return { wave: "noise", at, length: 0.07, pitch: [2600, 900], loudness, decay: 45 };
		}),
		{ wave: "noise", at: 1.75, length: 0.5, pitch: [3500, 700], loudness: 1.4, decay: 9 },
		{ wave: "sine", at: 1.75, length: 0.4, pitch: [160, 80], decay: 9 },
	],
	Explosion: [
		{ wave: "noise", at: 0, length: 2, pitch: [5000, 70], loudness: 2, decay: 1.8 },
		{ wave: "sine", at: 0, length: 1.4, pitch: [75, 28], decay: 2 },
	],
	Hammer: [
		crack(0, 900),
		...bell(0, 640, 0.35),
		{ wave: "sine", at: 0, length: 0.12, pitch: [220, 110], decay: 25 },
	],
	Laser: [
		{ wave: "saw", at: 0, length: 0.4, pitch: [2400, 140], loudness: 0.6, decay: 4 },
		{ wave: "sine", at: 0, length: 0.4, pitch: [3600, 210], loudness: 0.5, decay: 4 },
	],
	Push: [
		{ wave: "noise", at: 0, length: 0.4, pitch: [250, 1400], attack: 0.3 },
		{ wave: "sine", at: 0.38, length: 0.2, pitch: [150, 60], loudness: 0.5, decay: 16 },
	],
	Suction: [
		{ wave: "hiss", at: 0, length: 0.45, pitch: [400, 5000], loudness: 0.4, attack: 0.4 },
		{ wave: "sine", at: 0.42, length: 0.1, pitch: [280, 1300], decay: 12 },
	],
	Typewriter: [
		...series(7, (index) => crack(index * 0.13 + 0.05 * scattered(index), 1400, 0.8)),
		...bell(1, 2349, 0.8),
	],
	Voltage: [
		{ wave: "saw", at: 0, length: 1.1, pitch: [60, 60], loudness: 0.35, attack: 0.05 },
		{ wave: "square", at: 0, length: 1.1, pitch: [120, 124], loudness: 0.2, attack: 0.05 },
		...series(24, (index) => crack(scattered(index), 3000, scattered(index * 5))),
	],
	Whoosh: [
		{ wave: "noise", at: 0, length: 0.35, pitch: [300, 3500], attack: 0.3 },
		{ wave: "noise", at: 0.33, length: 0.5, pitch: [3500, 250], decay: 5 },
	],
	Wind: series(4, (index) => ({
		wave: "noise",
		at: index * 0.5,
		length: 1.3,
		pitch: index % 2 === 0 ? [220, 700] : [700, 260],
		attack: 0.6,
		decay: 0.9,
	})),
} satisfies Record<string, readonly SoundLayer[]>;

/** A sound that the tool has itself. */
export type SoundName = keyof typeof SOUNDS;

/** The tool's sounds, in the order that lists show them. */
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];

const files = new Map<SoundName, Uint8Array>();

/** The WAV file of one of the tool's sounds, made the first time that it is asked for. */
export function soundFile(name: SoundName): Uint8Array {
	const file = files.get(name) ?? waveFile(renderSound(SOUNDS[name]), SAMPLE_RATE);
	files.set(name, file);
	return file;
}
