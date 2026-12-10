import { type Effect, effectCommand } from "../../model/effect.ts";

/** A linear fade across the selection: up from silence to full level, or down from full level to silence. */
const fade = (up: boolean): Effect => ({
	id: up ? "effect.fade-in" : "effect.fade-out",
	name: up ? "Fade In" : "Fade Out",
	process: (channels) =>
		channels.map((samples) => {
			const last = Math.max(1, samples.length - 1);
			return samples.map((sample, i) => (sample * (up ? i : last - i)) / last);
		}),
});
export const commands = [true, false].map((up) => effectCommand(fade(up)));
