import { expect, test } from "vitest";
import { macroText } from "./macro-text.ts";
import { parseMacroText } from "./parse-macro-text.ts";

test("a macro file reads back as the steps it was written from", () => {
	const steps = [
		{ command: "effect.normalize", args: { peakAmplitude: -1 } },
		{ command: "save", args: { format: "mp3" } },
		{ command: "effect.invert", args: {} },
	];
	expect(macroText(steps)).toBe(
		'effect.normalize: peakAmplitude=-1\nsave: format="mp3"\neffect.invert:\n',
	);
	expect(parseMacroText(`${macroText(steps)}\n`)).toEqual(steps);
	expect(() => parseMacroText("!!")).toThrow("Line 1");
});
