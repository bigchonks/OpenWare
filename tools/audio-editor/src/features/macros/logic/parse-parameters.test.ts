import { expect, test } from "vitest";
import { parametersText } from "./parameters-text.ts";
import { parseParameters } from "./parse-parameters.ts";

test("reads back what parametersText writes, and bare words as text", () => {
	const args = { start: 0, end: 1.5, format: "mp3 file", tracks: [0, 2], removeDcOffset: true };
	expect(parseParameters(parametersText(args))).toEqual(args);
	expect(parseParameters(" format=mp3  peakAmplitude=-1 ")).toEqual({
		format: "mp3",
		peakAmplitude: -1,
	});
	expect(parseParameters("")).toEqual({});
});

test("refuses text that is not name=value pairs", () => {
	expect(() => parseParameters("start 0")).toThrow("name=value");
});
