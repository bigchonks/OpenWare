import { effectCommand } from "../../model/effect.ts";

/** The most samples Repair rebuilds at once, and what it says when the selection is longer. */
const MOST = 128;
const TOO_LONG = `The Repair effect is intended to be used on very short sections of damaged audio (up to ${MOST} samples). Zoom in and select a tiny fraction of a second to repair.`;
/** The samples from `first` to before `last` rebuilt on a cubic curve that meets the audio on each side at its level and slope there. */
function rebuilt(samples: Float32Array, first: number, last: number): Float32Array {
	const at = (index: number) => samples[Math.min(Math.max(index, 0), samples.length - 1)] ?? 0;
	const [steps, from, to] = [last - first + 1, at(first - 1), at(last)];
	const [leaving, arriving] = [(from - at(first - 2)) * steps, (at(last + 1) - to) * steps];
	const out = samples.slice();
	for (let i = first; i < last; i++) {
		const t = (i - first + 1) / steps;
		out[i] =
			(1 - t) ** 2 * ((1 + 2 * t) * from + t * leaving) +
			t ** 2 * ((3 - 2 * t) * to + (t - 1) * arriving);
	}
	return out;
}
/** Repair, which rebuilds a tiny damaged stretch of each selected channel from the audio on each side, and refuses a longer one, changing nothing. */
export const repairCommand = effectCommand({
	id: "effect.repair",
	name: "Repair",
	whole: true,
	process: (channels, { first, last }) => {
		if (Number(last) - Number(first) > MOST) throw new Error(TOO_LONG);
		return channels.map((samples) => rebuilt(samples, Number(first), Number(last)));
	},
});
