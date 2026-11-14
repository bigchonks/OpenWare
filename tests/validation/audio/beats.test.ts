import { expect, test } from "vitest";
import { type Editor, expectSelection, openEditor } from "./support.ts";

/** gap.wav with the Timeline in Beats and Measures, snapping to quarter notes. */
async function quarterNoteGrid(): Promise<Editor> {
	const tool = await openEditor("gap.wav");
	await tool.run("view.timeline", { format: "beats" });
	await tool.run("view.snap", { on: true });
	await tool.run("view.snap-to", { to: "1/4" });
	return tool;
}

test("audio.beats.grid", async () => {
	const tool = await quarterNoteGrid();
	expect(tool.state().view.timeline, "the ruler labels bars and beats").toBe("beats");
	await tool.run("select.drag", { start: 0.6, end: 2.4, tracks: [0] });
	expectSelection(tool, 0.5, 2.5);
});

test("audio.beats.tempo", async () => {
	const tool = await quarterNoteGrid();
	await tool.run("project.tempo", { tempo: 60 });
	expect(tool.state().project.tempo).toBe(60);
	await tool.run("select.drag", { start: 0.6, end: 2.4, tracks: [0] });
	expectSelection(tool, 1, 2);
});
