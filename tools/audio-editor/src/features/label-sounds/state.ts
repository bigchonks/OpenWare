import { choiceField, type EffectField, sliderField } from "../../model/effect.ts";
import { labelingCommand } from "../../model/labeling-command.ts";
import { audibleMono, project } from "../../model/project.ts";
import { nextTrackName } from "../../shared/next-track-name.ts";

type Label = { text: string; start: number; end: number };
type Placing = { type: string; lead: number; trail: number; text: string };

const numbered = (text: string, index: number) =>
	text.replace(/(#+)(\d*)/, (_, hashes: string, first: string) =>
		String(Number(first || 1) + index).padStart(hashes.length, "0"),
	);

/** Labels for `sounds`: a point before or after each, a region around each, or between pairs. */
export function soundLabels(
	sounds: [number, number][],
	{ type, lead, trail, text }: Placing,
): Label[] {
	const spans: [number, number][] = sounds.map(([start, end]) => [
		Math.max(0, start - lead),
		end + trail,
	]);
	const placed: [number, number][] =
		{
			"point-before-sound": spans.map(([start]): [number, number] => [start, start]),
			"point-after-sound": spans.map(([, end]): [number, number] => [end, end]),
			"region-between-sounds": spans
				.slice(1)
				.map(([start], i): [number, number] => [spans[i]?.[1] ?? 0, start]),
		}[type] ?? spans;
	return placed.map(([start, end], i) => ({ text: numbered(text, i), start, end }));
}

const WINDOW = 0.01;

function soundLevels(samples: Float32Array, rate: number, measurement: string): Float32Array {
	if (measurement === "peak-level") return samples.map(Math.abs);
	const squared = measurement === "rms-level";
	const sums = new Float64Array(samples.length + 1);
	samples.forEach((x, i) => {
		sums[i + 1] = (sums[i] ?? 0) + (squared ? x * x : Math.abs(x));
	});
	const half = Math.round((WINDOW * rate) / 2);
	return samples.map((_, i) => {
		const [from, to] = [Math.max(0, i - half), Math.min(samples.length, i + half + 1)];
		const mean = ((sums[to] ?? 0) - (sums[from] ?? 0)) / (to - from);
		return squared ? Math.sqrt(mean) : mean;
	});
}

/** Sounds in `levels` as [first loud sample, one past last]: runs reaching `threshold`, split by gaps of `silence` samples, at least `interval` apart. */
function soundSpans(
	levels: Float32Array,
	threshold: number,
	silence: number,
	interval: number,
): [number, number][] {
	const spans: [number, number][] = [];
	levels.forEach((level, i) => {
		if (level < threshold) return;
		const last = spans.at(-1);
		if (last && (i - last[1] < silence || i - last[0] < interval)) last[1] = i + 1;
		else spans.push([i, i + 1]);
	});
	return spans;
}

const secondsField = (arg: string, label: string): EffectField => ({
	arg,
	label,
	min: 0,
	step: 0.01,
});

/** Labels the sounds in the selection on a new label track. */
export const labelSoundsCommand = labelingCommand(
	{
		id: "analyze.label-sounds",
		name: "Label Sounds",
		fields: [
			sliderField("thresholdLevel", "Threshold level (dB)", [-100, 0, 0.1]),
			choiceField("thresholdMeasurement", "Threshold measurement", [
				"Peak level",
				"Average level",
				"RMS level",
			]),
			secondsField("minimumSilenceDuration", "Minimum silence duration (seconds)"),
			secondsField("minimumLabelInterval", "Minimum label interval (seconds)"),
			choiceField("labelType", "Label type", [
				"Point before sound",
				"Point after sound",
				"Region around sounds",
				"Region between sounds",
			]),
			secondsField("maximumLeadingSilence", "Maximum leading silence (seconds)"),
			secondsField("maximumTrailingSilence", "Maximum trailing silence (seconds)"),
			{ arg: "labelText", label: "Label text" },
		],
		defaults: {
			...{ thresholdLevel: -30, thresholdMeasurement: "peak-level", minimumSilenceDuration: 1 },
			...{ minimumLabelInterval: 1, labelType: "region-around-sounds", labelText: "Sound ##1" },
			...{ maximumLeadingSilence: 0, maximumTrailingSilence: 0 },
		},
	},
	(track, [start, end], settings) => {
		const rate = track.sampleRate;
		const samples = (arg: string) => Math.round(Number(settings[arg]) * rate);
		const levels = soundLevels(
			audibleMono(track, [start, end]),
			rate,
			String(settings.thresholdMeasurement),
		);
		const threshold = 10 ** (Number(settings.thresholdLevel) / 20);
		const spans = soundSpans(
			levels,
			threshold,
			samples("minimumSilenceDuration"),
			samples("minimumLabelInterval"),
		);
		const sounds = spans.map((span): [number, number] => [
			start + span[0] / rate,
			start + span[1] / rate,
		]);
		return soundLabels(sounds, {
			type: String(settings.labelType),
			lead: Number(settings.maximumLeadingSilence),
			trail: Number(settings.maximumTrailingSilence),
			text: String(settings.labelText),
		});
	},
	{
		track: () =>
			nextTrackName(
				"Labels",
				project.tracks.map((track) => track.name),
			),
		none: "No sounds were found.",
	},
);
