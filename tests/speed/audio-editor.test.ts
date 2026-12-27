import { expect, test } from "vitest";
import type { AudioSaveOptions } from "../../packages/tool-sdk/src/headless/index.ts";
import {
	type Editor,
	openFiles,
	RATE,
	random,
	selectAll,
	sine,
	waveTrack,
	wavFile,
} from "../validation/audio/support.ts";

// Work on a long recording, for the time each command takes (docs/harness.md#speed). A test checks
// just enough to know that the command did its work: the validation tests check the rest.

const SECONDS = 20;

/** The editor with a stereo recording open and all of it selected: two tones with quiet noise. */
async function recording(name: string): Promise<Editor> {
	const values = random(name);
	const channel = () =>
		sine(values.int(300, 500), SECONDS, 0.4).map((sample) => sample + values.float(-0.02, 0.02));
	const tool = await openFiles(wavFile("recording.wav", channel(), channel()));
	await selectAll(tool);
	return tool;
}

const EFFECTS: [name: string, args?: Readonly<Record<string, unknown>>][] = [
	["amplify", { amplification: -3 }],
	["normalize"],
	["loudness-normalization"],
	["compressor", { threshold: -20, ratio: 4 }],
	["limiter", { threshold: -10 }],
	["bass-treble", { bass: 6 }],
	["graphic-eq", { bands: { 100: -12 } }],
	["filter-curve"],
	["high-pass", { frequency: 1000, rollOff: 12 }],
	["echo", { delayTime: 0.5, decayFactor: 0.5 }],
	["reverb"],
	["phaser"],
	["distortion"],
	["click-removal"],
	["fade-in"],
];

for (const [effect, args] of EFFECTS) {
	test(`speed: effect.${effect}`, async () => {
		const tool = await recording(`speed.${effect}`);
		await tool.run(`effect.${effect}`, args);
		expect(waveTrack(tool).clips.length).toBeGreaterThan(0);
	});
}

const FORMATS: AudioSaveOptions[] = [
	{ format: "wav" },
	{ format: "flac" },
	{ format: "mp3", bitrateMode: "constant", bitrate: 128 },
	{ format: "ogg" },
];

for (const options of FORMATS) {
	test(`speed: save as ${options.format}`, async () => {
		const tool = await recording(`speed.save.${options.format}`);
		expect((await tool.save({ ...options })).bytes.length).toBeGreaterThan(RATE);
	});
}
