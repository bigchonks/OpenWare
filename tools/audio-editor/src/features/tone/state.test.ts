import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { project } from "../../model/project.ts";

test("Tone with no track selected goes on a new track named Tone at 0 s, selected, as one undo step", async () => {
	const tool = createSession();
	const duration = 8 / 44100;
	await tool.run("generate.tone", {
		waveform: "square",
		frequency: 11025,
		amplitude: 0.5,
		duration,
	});
	expect(Array.from(project.tracks[0]?.channels[0] ?? []).join()).toBe(
		"0.5,0.5,-0.5,-0.5,0.5,0.5,-0.5,-0.5",
	);
	expect(project.tracks.map((track) => `${track.name} ${track.selected}`)).toEqual(["Tone true"]);
	expect(project.tracks[0]?.clips.map(({ name, end }) => `${name} ${end}`)).toEqual([
		`Tone ${duration}`,
	]);
	expect(project.selection.end).toBe(duration);
	expect(tool.state().history.steps.at(-1)?.name).toBe("Tone");
});
test("Tone's Duration opens at the selection's length, or 30 s with only a cursor", async () => {
	const tool = createSession();
	await tool.run("select.time", { start: 1, end: 1.5, tracks: [] });
	expect((await tool.run("effect.settings", { effect: "generate.tone" })) as object).toEqual({
		duration: 0.5,
		waveform: "sine",
		frequency: 440,
		amplitude: 0.8,
	});
	await tool.run("select.time", { start: 1, end: 1, tracks: [] });
	expect(await tool.run("effect.settings", { effect: "generate.tone" })).toHaveProperty(
		"duration",
		30,
	);
});
test("Tone refuses a Duration of 0 s and changes nothing", async () => {
	const tool = createSession();
	await expect(tool.run("generate.tone", { duration: 0 })).rejects.toThrow(
		"Choose a Duration above 0 s.",
	);
	expect(project.tracks).toHaveLength(0);
});
