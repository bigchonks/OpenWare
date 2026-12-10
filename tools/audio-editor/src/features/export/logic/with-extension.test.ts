import { expect, test } from "vitest";
import { withExtension } from "./with-extension.ts";

test("adds the extension only when the name lacks it", () => {
	expect(withExtension("tone", "wav")).toBe("tone.wav");
	expect(withExtension("tone.WAV", "wav")).toBe("tone.WAV");
	expect(withExtension("tone.mp3", "wav")).toBe("tone.mp3.wav");
});
