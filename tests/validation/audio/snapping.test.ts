import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import { expectSelection, openEditor, random, selectedTracks } from "./support.ts";

/** Two whole seconds drawn from `values` within gap.wav's first 2.5 s, the second after the first. */
function lines(values: Random): [number, number] {
	const first = values.int(0, 1);
	return [first, values.int(first + 1, 2)];
}

/** `time` and `off` seconds, to the millisecond. */
const at = (time: number, off: number): number => Math.round((time + off) * 1000) / 1000;

test("audio.snapping.seconds", async () => {
	const values = random("audio.snapping.seconds");
	const [first, last] = lines(values);
	// Each end of the drag 0.1 to 0.3 s from its line, either side of it while still after 0.
	const off = (line: number) => (line > 0 ? values.pick([-1, 1]) : 1) * values.float(0.1, 0.3);
	const tool = await openEditor("gap.wav");
	await tool.run("view.snap", { on: true });
	await tool.run("view.snap-to", { to: "seconds" });
	expect(tool.state().view.snap, "Snap reads as checked").not.toBe("off");
	expect(tool.state().view.snapTo).toBe("seconds");
	const [start, end] = [at(first, off(first)), at(last, off(last))];
	await tool.run("select.drag", { start, end, tracks: [0] });
	expectSelection(tool, first, last);
	expect(selectedTracks(tool), "the track dragged across").toEqual([0]);
});

test("audio.snapping.prior", async () => {
	const values = random("audio.snapping.prior");
	const [first, last] = lines(values);
	const tool = await openEditor("gap.wav");
	await tool.run("view.snap-to", { to: "seconds" });
	await tool.run("select.snap-mode", { mode: "prior" });
	expect(tool.state().view.snap, "Snap reads as checked, snapping to the line before").toBe(
		"prior",
	);
	// Snapping to the line before, each end of the drag goes down to the whole second before it.
	const [start, end] = [at(first, values.float(0.1, 0.9)), at(last, values.float(0.1, 0.9))];
	await tool.run("select.drag", { start, end, tracks: [0] });
	expectSelection(tool, first, last);
});
