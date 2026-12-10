import { effectCommand } from "../../model/effect.ts";
import { audibleMono, isAudio, project } from "../../model/project.ts";

interface Detection {
	maximumPause: number;
	outerFadeDownLength: number;
	outerFadeUpLength: number;
	threshold: number;
}

const LEVEL_WINDOW = 100;

function levelAbove(threshold: number): (sample: number) => boolean {
	const squares = new Float64Array(LEVEL_WINDOW);
	const limit = 10 ** (threshold / 10) * LEVEL_WINDOW;
	let [sum, at] = [0, 0];
	return (sample) => {
		sum += sample * sample - (squares[at] ?? 0);
		squares[at] = sample * sample;
		at = (at + 1) % LEVEL_WINDOW;
		return sum > limit;
	};
}

/** End of a loud run from `from`: last loud sample before `pause` quiet ones, or the end. */
function runEnd(loud: readonly boolean[], from: number, pause: number): number {
	let quiet = 0;
	for (let i = from; i < loud.length; i++) {
		quiet = loud[i] ? 0 : quiet + 1;
		if (quiet >= pause) return i - quiet;
	}
	return loud.length - quiet;
}

/** Sample spans of `control` to duck: from level above the threshold until below it for the maximum pause, widened by the fades. */
function duckRegions(control: Float32Array, settings: Detection, rate: number): [number, number][] {
	const [down, up] = [settings.outerFadeDownLength, settings.outerFadeUpLength];
	const pause = Math.max(1, Math.round(Math.max(settings.maximumPause, down + up) * rate));
	const [before, after] = [Math.round(down * rate), Math.round(up * rate)];
	const level = levelAbove(settings.threshold);
	const measured = control.subarray(before, Math.max(before, control.length - after));
	const loud = Array.from(measured, (sample) => level(sample));
	const regions: [number, number][] = [];
	for (let start = loud.indexOf(true); start >= 0; ) {
		const end = runEnd(loud, start, pause);
		regions.push([start, end + before + after]);
		start = loud.indexOf(true, end + 1);
	}
	return regions;
}

interface Ducking {
	amount: number;
	down: number;
	up: number;
}

function ducked(
	samples: Float32Array,
	regions: [number, number][],
	ducking: Ducking,
): Float32Array {
	const out = samples.slice();
	const [downStep, upStep] = [ducking.down, ducking.up].map(
		(length) => ducking.amount / Math.max(1, length),
	);
	for (const [start, end] of regions) {
		for (let i = Math.max(0, start); i < Math.min(end, out.length); i++) {
			const gain = Math.max(
				(downStep ?? 0) * (i - start),
				(upStep ?? 0) * (end - i),
				ducking.amount,
			);
			out[i] = (out[i] ?? 0) * 10 ** (gain / 20);
		}
	}
	return out;
}

const NO_CONTROL =
	"Auto Duck needs a control track which must be placed below the selected track(s).";

function controlTrack() {
	const below = project.tracks[project.tracks.map((track) => track.selected).lastIndexOf(true) + 1];
	return below && isAudio(below) ? below : undefined;
}

const seconds = (label: string) => `${label} (seconds)`;
const DETECTION = {
	maximumPause: 1,
	outerFadeDownLength: 0.5,
	outerFadeUpLength: 0.5,
	threshold: -30,
};

export const autoDuckCommand = effectCommand({
	id: "effect.auto-duck",
	name: "Auto Duck",
	fields: [
		{ arg: "duckAmount", label: "Duck amount (dB)", max: 0, step: 0.1 },
		{ arg: "maximumPause", label: seconds("Maximum pause"), min: 0, step: 0.01 },
		{ arg: "outerFadeDownLength", label: seconds("Outer fade down length"), min: 0, step: 0.01 },
		{ arg: "outerFadeUpLength", label: seconds("Outer fade up length"), min: 0, step: 0.01 },
		{ arg: "innerFadeDownLength", label: seconds("Inner fade down length"), min: 0, step: 0.01 },
		{ arg: "innerFadeUpLength", label: seconds("Inner fade up length"), min: 0, step: 0.01 },
		{ arg: "threshold", label: "Threshold (dB)", max: 0, step: 0.1 },
	],
	defaults: { duckAmount: -12, ...DETECTION, innerFadeDownLength: 0.5, innerFadeUpLength: 0.5 },
	refusal: () => (controlTrack() ? undefined : NO_CONTROL),
	process: (channels, settings, rate) => {
		const control = controlTrack();
		if (control === undefined) return channels;
		const span = [Number(settings.first) / rate, Number(settings.last) / rate];
		const value = (key: string) => Number(settings[key]);
		const detection = Object.fromEntries(Object.keys(DETECTION).map((key) => [key, value(key)]));
		const scale = rate / control.sampleRate;
		const regions = duckRegions(
			audibleMono(control, span),
			detection as typeof DETECTION,
			control.sampleRate,
		);
		const fade = (outer: string, inner: string) => Math.round((value(outer) + value(inner)) * rate);
		const ducking = {
			amount: value("duckAmount"),
			down: fade("outerFadeDownLength", "innerFadeDownLength"),
			up: fade("outerFadeUpLength", "innerFadeUpLength"),
		};
		const scaled = regions.map(([from, to]): [number, number] => [
			Math.round(from * scale),
			Math.round(to * scale),
		]);
		return channels.map((samples) => ducked(samples, scaled, ducking));
	},
});
