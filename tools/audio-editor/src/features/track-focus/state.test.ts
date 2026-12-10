import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

const tracks = (count: number) => {
	const tool = createSession();
	for (let i = 0; i < count; i++) addTrack(`t${i}`, 4, [new Float32Array(4)]);
	return tool;
};
const selected = (tool: ReturnType<typeof createSession>) =>
	tool.state().tracks.flatMap((track, i) => (track.selected ? [i] : []));

test("Up and Down move the focus between tracks, stopping at the ends, and Enter toggles the focused track", async () => {
	const tool = tracks(3);
	await tool.run("focus.next");
	expect(tool.state().focus).toBe(0);
	for (const id of ["focus.next", "focus.next", "focus.next"]) await tool.run(id);
	expect(tool.state().focus).toBe(2);
	await tool.run("focus.toggle");
	await tool.run("focus.previous");
	expect([tool.state().focus, ...selected(tool)].join()).toBe("1,2");
	await tool.run("focus.previous-select");
	expect([tool.state().focus, ...selected(tool)].join()).toBe("0,0,1,2");
});

test("Track commands without a track act on the focused one, and the Track menu lists its items", async () => {
	const tool = tracks(2);
	await tool.run("track.mute");
	expect(tool.state().tracks.some((track) => "mute" in track && track.mute)).toBe(false);
	await tool.run("track.focus", { track: 1 });
	await tool.run("track.gain", { gain: -3 });
	const items = (await tool.run("track.menu")) as string[];
	expect(items.slice(0, 2).join()).toBe("Rename Track,Move Track Up");
	expect(
		tool
			.state()
			.tracks.map((track) => ("gain" in track ? track.gain : 0))
			.join(),
	).toBe("0,-3");
});
