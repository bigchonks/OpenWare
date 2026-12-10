import { resizingCommand } from "../../model/generator.ts";

/** Repeat, which adds copies of the selected audio straight after it. */
export const repeatSelectionCommand = resizingCommand({
	id: "effect.repeat",
	name: "Repeat",
	fields: [{ arg: "numberOfRepeatsToAdd", label: "Number of repeats to add", min: 1, step: 1 }],
	defaults: { numberOfRepeatsToAdd: 1 },
	process: (channels, settings) => {
		const times = 1 + Math.max(1, Math.round(Number(settings.numberOfRepeatsToAdd)));
		return channels.map((samples) => {
			const out = new Float32Array(samples.length * times);
			for (let copy = 0; copy < times; copy++) out.set(samples, copy * samples.length);
			return out;
		});
	},
});
