import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

test("Cut leaves lines while Enable cut lines is on, which restore or go, as one undo step each", async () => {
	const tool = createSession();
	addTrack("ramp", 100, [Float32Array.from({ length: 100 }, (_, i) => i / 100)], []);
	const lines = () =>
		tool.state().tracks.flatMap((track) => ("cutLines" in track ? track.cutLines : []));
	await tool.run("preferences.set", { enableCutLines: true });
	for (const start of [0.6, 0.1]) {
		await tool.run("select.time", { start, end: start + 0.2, tracks: [0] });
		await tool.run("edit.cut");
	}
	expect(lines()).toEqual([0.1, 0.6]);
	await tool.run("cut-line.restore", { track: 0, line: 0 });
	expect(lines().map((at) => at.toFixed(2))).toEqual(["0.80"]);
	await tool.run("cut-line.remove", { track: 0, line: 0 });
	expect(lines()).toEqual([]);
	await tool.run("history.undo");
	await tool.run("preferences.set", { enableCutLines: false });
	await tool.run("select.time", { start: 0, end: 0.1, tracks: [0] });
	await tool.run("edit.cut");
	expect(lines()).toHaveLength(1);
	await expect(tool.run("cut-line.remove", { track: 0, line: 3 })).rejects.toThrow("no cut line 3");
});
