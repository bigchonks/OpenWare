import { expect, test } from "vitest";
import { expectSelection, openEditor } from "./support.ts";

test("audio.snapping.seconds", async () => {
	const tool = await openEditor("gap.wav");
	await tool.run("view.snap", { on: true });
	await tool.run("view.snap-to", { to: "seconds" });
	expect(tool.state().view.snap, "Snap reads as checked").not.toBe("off");
	expect(tool.state().view.snapTo).toBe("seconds");
	await tool.run("select.drag", { start: 0.9, end: 2.2, tracks: [0] });
	expectSelection(tool, 1, 2);
});

test("audio.snapping.prior", async () => {
	const tool = await openEditor("gap.wav");
	await tool.run("view.snap-to", { to: "seconds" });
	await tool.run("select.snap-mode", { mode: "prior" });
	expect(tool.state().view.snap, "Snap reads as checked, snapping to the line before").toBe(
		"prior",
	);
	await tool.run("select.drag", { start: 0.9, end: 2.2, tracks: [0] });
	expectSelection(tool, 0, 2);
});
