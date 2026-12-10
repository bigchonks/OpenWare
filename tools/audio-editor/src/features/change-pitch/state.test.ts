import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";
import { foundFrequency } from "./logic/found-frequency.ts";

const sine = (hz: number) =>
	Float32Array.from({ length: 8000 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / 8000));

test("Pitch detection finds a tone's frequency, low or high, and nothing in silence", () => {
	for (const hz of [55, 220, 1500])
		expect(Math.abs(foundFrequency(sine(hz), 8000) / hz - 1)).toBeLessThan(0.005);
	expect(foundFrequency(new Float32Array(8000), 8000)).toBe(0);
});

test("Change Pitch opens on the note found, and an octave up doubles the frequency keeping the length", async () => {
	const tool = createSession();
	addTrack("sine", 8000, [sine(220)]);
	await tool.run("select.all");
	const opened = await tool.run("effect.settings", {
		effect: "effect.change-pitch",
		settings: { pitchTo: "A", octaveTo: 4 },
	});
	expect(opened).toMatchObject({ pitchFrom: "A", octaveFrom: 3, pitchTo: "A", octaveTo: 4 });
	await tool.run("effect.change-pitch", { semitones: 12 });
	const samples = project.tracks[0]?.channels[0] ?? new Float32Array();
	expect(samples.length).toBe(8000);
	expect(Math.abs(foundFrequency(samples, 8000) / 440 - 1)).toBeLessThan(0.01);
});
