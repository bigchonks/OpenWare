import { expect, test } from "vitest";
import { replaceExtension } from "./replace-extension.ts";

test("swaps the old format's extension for the new one, in any case", () => {
	expect(replaceExtension("tone.wav", "wav", "flac")).toBe("tone.flac");
	expect(replaceExtension("tone.WAV", "wav", "mp3")).toBe("tone.mp3");
});

test("leaves a name without the old extension as it is", () => {
	expect(replaceExtension("tone", "wav", "flac")).toBe("tone");
	expect(replaceExtension("tone.mp3", "wav", "flac")).toBe("tone.mp3");
});
