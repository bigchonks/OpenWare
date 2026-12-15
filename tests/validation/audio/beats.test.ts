import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import { type Editor, expectSelection, openEditor, random } from "./support.ts";

/** gap.wav with the Timeline in Beats and Measures, snapping to quarter notes. */
async function quarterNoteGrid(): Promise<Editor> {
	const tool = await openEditor("gap.wav");
	await tool.run("view.timeline", { format: "beats" });
	await tool.run("view.snap", { on: true });
	await tool.run("view.snap-to", { to: "1/4" });
	return tool;
}

/**
 * A drag drawn from `values` over a grid of quarter notes `beat` seconds apart: from near one line
 * to near a later one, never more than 3/10 of a beat off, within the first 2.8 s. Gives where it
 * starts and ends, and the lines it snaps to.
 */
function dragNearLines(
	values: Random,
	beat: number,
): { drag: [number, number]; lines: [number, number] } {
	const last = Math.floor(2.8 / beat);
	const from = values.int(1, last - 1);
	const to = values.int(from + 1, last);
	const off = () => Math.round(values.pick([-1, 1]) * beat * values.float(0.1, 0.3) * 1000) / 1000;
	return { drag: [from * beat + off(), to * beat + off()], lines: [from * beat, to * beat] };
}

test("audio.beats.grid", async () => {
	const { drag, lines } = dragNearLines(random("audio.beats.grid"), 0.5);
	const tool = await quarterNoteGrid();
	expect(tool.state().view.timeline, "the ruler labels bars and beats").toBe("beats");
	await tool.run("select.drag", { start: drag[0], end: drag[1], tracks: [0] });
	expectSelection(tool, ...lines);
});

test("audio.beats.tempo", async () => {
	const values = random("audio.beats.tempo");
	const tempo = values.pick([60, 75, 80, 100, 150]);
	const { drag, lines } = dragNearLines(values, 60 / tempo);
	const tool = await quarterNoteGrid();
	await tool.run("project.tempo", { tempo });
	expect(tool.state().project.tempo).toBe(tempo);
	await tool.run("select.drag", { start: drag[0], end: drag[1], tracks: [0] });
	expectSelection(tool, ...lines);
});
