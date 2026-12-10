import { effectCommand } from "../../model/effect.ts";

/** Echo, which repeats the selection after each delay at the level before times the decay factor, inside the selection. */
export const echoCommand = effectCommand({
	id: "effect.echo",
	name: "Echo",
	fields: [
		{ arg: "delayTime", label: "Delay time (seconds)", min: 0.001, step: 0.001 },
		{ arg: "decayFactor", label: "Decay factor", min: 0, step: 0.01 },
	],
	defaults: { delayTime: 1, decayFactor: 0.5 },
	process: (channels, settings, rate) => {
		const delay = Math.max(1, Math.round(Number(settings.delayTime) * rate));
		const decay = Number(settings.decayFactor);
		return channels.map((samples) => {
			const out = samples.slice();
			for (let i = delay; i < out.length; i++)
				out[i] = (out[i] ?? 0) + decay * (out[i - delay] ?? 0);
			return out;
		});
	},
});
