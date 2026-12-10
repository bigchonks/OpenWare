import { effectCommand } from "../../model/effect.ts";

/** Reverse, which plays the selection backwards, sample for sample. */
export const reverseCommand = effectCommand({
	id: "effect.reverse",
	name: "Reverse",
	process: (channels) => channels.map((samples) => samples.slice().reverse()),
});
