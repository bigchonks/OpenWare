import { sliderField } from "../../model/effect.ts";
import { labelingCommand } from "../../model/labeling-command.ts";
import { audibleMono, project } from "../../model/project.ts";
import { nextTrackName } from "../../shared/next-track-name.ts";

/** Seconds for the followed level to fall to a third, so it holds between a beat's cycles. */
const FALL = 0.1;

function beatTimes(samples: Float32Array, rate: number, share: number): number[] {
	const fall = Math.exp(-1 / (FALL * rate));
	let level = 0;
	const levels = samples.map((sample) => {
		level = Math.max(Math.abs(sample), level * fall);
		return level;
	});
	const threshold = share * levels.reduce((peak, each) => Math.max(peak, each), 0);
	const times: number[] = [];
	levels.forEach((each, i) => {
		if (each > threshold && (levels[i - 1] ?? 0) <= threshold) times.push(i / rate);
	});
	return times;
}

/** Adds point label B at each beat, on a new label track. */
export const beatFinderCommand = labelingCommand(
	{
		id: "analyze.beat-finder",
		name: "Beat Finder",
		fields: [sliderField("thresholdPercentage", "Threshold Percentage", [5, 100, 1])],
		defaults: { thresholdPercentage: 65 },
	},
	(track, span, { thresholdPercentage }) => {
		const share = Number(thresholdPercentage) / 100;
		const beats = beatTimes(audibleMono(track, span), track.sampleRate, share);
		return beats.map((time) => ({ text: "B", start: span[0] + time, end: span[0] + time }));
	},
	{
		track: () =>
			nextTrackName(
				"Labels",
				project.tracks.map((track) => track.name),
			),
		none: "No beats were found.",
	},
);
