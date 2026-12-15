import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	makeTone,
	openEditor,
	openFiles,
	random,
	TOLERANCE,
} from "../audio/support.ts";

test("audio.preferences.rate", async () => {
	const tone = makeTone(random("audio.preferences.rate"));
	const tool = await openFiles(tone.file);
	await tool.run("preferences.set", { projectSampleRate: 48000 });
	expect(tool.state().project.rate, "the project rate").toBe(48000);
	const audio = await exported(tool);
	expect(audio.sampleRate).toBe(48000);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const { frequency } = tone;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
});

test("audio.preferences.language", async () => {
	const tool = await openEditor();
	expect(tool.state().language, "the language at first").toBe("en");
	await tool.run("preferences.language", { language: "de" });
	expect(tool.state().language, "the language chosen").toBe("de");
	await expect(
		tool.run("preferences.language", { language: "tlh" }),
		"a language Openware does not have",
	).rejects.toThrow();
	expect(tool.state().language, "the language after one that was rejected").toBe("de");
	await tool.run("preferences.language", { language: "zh-Hans" });
	expect(tool.state().language).toBe("zh-Hans");
});
