import { labelingCommand } from "../../model/labeling-command.ts";
import { audibleSamples } from "../../model/project.ts";

const FULL_SCALE = 1 - 1 / 32768;

/** Runs of clipped samples as [first, after last]: starts after `start` full-scale samples in a row, ends after `stop` below full scale. */
function clippedRuns(samples: Float32Array, start: number, stop: number): [number, number][] {
	const runs: [number, number][] = [];
	let [first, clipped, quiet] = [0, 0, 0];
	samples.forEach((sample, i) => {
		if (Math.abs(sample) >= FULL_SCALE) {
			if (clipped === 0) first = i;
			[clipped, quiet] = [clipped + 1, 0];
		} else if (clipped >= start && ++quiet >= stop) {
			runs.push([first, i + 1 - quiet]);
			[clipped, quiet] = [0, 0];
		} else if (clipped < start) clipped = 0;
	});
	return runs;
}

export const findClippingCommand = labelingCommand(
	{
		id: "analyze.find-clipping",
		name: "Find Clipping",
		fields: [
			{ arg: "startThreshold", label: "Start threshold (samples)", min: 1, step: 1 },
			{ arg: "stopThreshold", label: "Stop threshold (samples)", min: 1, step: 1 },
		],
		defaults: { startThreshold: 3, stopThreshold: 3 },
	},
	(track, [start, end], settings) =>
		track.channels.flatMap((_, channel) => {
			const samples = audibleSamples(track, channel, [start, end]);
			const runs = clippedRuns(
				samples,
				Number(settings.startThreshold),
				Number(settings.stopThreshold),
			);
			const at = (sample: number) => start + sample / track.sampleRate;
			return runs.map(([first, last]) => ({ text: "Clipped", start: at(first), end: at(last) }));
		}),
	{ track: () => "Clipping", none: "No clipping was found." },
);
