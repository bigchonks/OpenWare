import { expect, test } from "vitest";
import { soundLabels } from "./state.ts";

const sounds: [number, number][] = [
	[0.5, 0.6],
	[1, 1.1],
];
const placing = { type: "region-around-sounds", lead: 0.1, trail: 0, text: "Hit ###7" };

test("labels go around, before, after or between the sounds, numbered from the label text", () => {
	expect(soundLabels(sounds, placing).map(({ text, start }) => [text, start])).toEqual([
		["Hit 007", 0.4],
		["Hit 008", 0.9],
	]);
	const between = soundLabels(sounds, { ...placing, type: "region-between-sounds", text: "Gap" });
	expect(between).toEqual([{ text: "Gap", start: 0.6, end: 0.9 }]);
	expect(soundLabels(sounds, { ...placing, type: "point-after-sound" })[1]?.start).toBe(1.1);
});
