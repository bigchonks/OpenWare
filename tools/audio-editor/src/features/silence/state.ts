import { generatorCommand } from "../../model/generator.ts";

/** Silence, which generates digital silence; its dialog has only Duration. */
export const silenceCommand = generatorCommand({
	id: "generate.silence",
	name: "Silence",
	fields: [],
	process: (silence) => silence,
});
