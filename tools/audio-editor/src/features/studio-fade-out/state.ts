import { effectCommand } from "../../model/effect.ts";

/** The highest cutoff of Studio Fade Out's closing filter, in Hz, where it lets everything through. */
const OPEN = 20000;
/** Studio Fade Out: a curved fade to silence through a low-pass filter that closes as it goes, so high frequencies fade first. */
export const studioFadeOutCommand = effectCommand({
	id: "effect.studio-fade-out",
	name: "Studio Fade Out",
	process: (channels, _settings, rate) =>
		channels.map((samples) => {
			const last = Math.max(1, samples.length - 1);
			let low = samples[0] ?? 0;
			return samples.map((sample, i) => {
				const left = (1 - i / last) ** 2;
				low += (1 - Math.exp((-2 * Math.PI * OPEN * left) / rate)) * (sample - low);
				return low * left;
			});
		}),
});
