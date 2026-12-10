import { effectCommand } from "../../model/effect.ts";

/** Invert, which negates every selected sample. */
export const invertCommand = effectCommand({
	id: "effect.invert",
	name: "Invert",
	process: (channels) => channels.map((samples) => samples.map((sample) => -sample)),
});
