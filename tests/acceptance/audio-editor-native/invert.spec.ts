import { sameSamples } from "@openware/e2e/audio";
import {
	choose,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	selectAll,
	test,
} from "./support.ts";

test("audio.invert.samples", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, "Effect", "Special", "Invert");
	const audio = await exportAudio(app);
	const tone = await fixtureAudio("tone.wav");
	const negated = (tone.channels[0] ?? new Float32Array()).map((sample) => -sample);
	expect(audio.channels).toHaveLength(1);
	expect(sameSamples(audio.channels[0] ?? new Float32Array(), negated)).toBe(true);
});
