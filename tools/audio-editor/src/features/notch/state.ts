import { effectCommand, filtered } from "../../model/effect.ts";

/** Notch Filter, which removes a narrow band around its frequency, the narrower the higher Q is. */
export const notchCommand = effectCommand({
	id: "effect.notch-filter",
	name: "Notch Filter",
	fields: [
		{ arg: "frequency", label: "Frequency (Hz)", min: 1, step: 0.1 },
		{ arg: "q", label: "Q (higher value reduces width)", min: 0.1, step: 0.1 },
	],
	defaults: { frequency: 60, q: 1 },
	process: (channels, settings, rate) => {
		const w = (2 * Math.PI * Math.min(Number(settings.frequency), rate * 0.49)) / rate;
		const alpha = Math.sin(w) / (2 * Math.max(0.1, Number(settings.q)));
		const edge = -2 * Math.cos(w);
		const section = [1, edge, 1, edge, 1 - alpha].map((each) => each / (1 + alpha));
		return channels.map((samples) => filtered(samples, section));
	},
});
