import { expect, test } from "vitest";
import { componentChanges, openEditor, selectAll } from "./support.ts";

test("audio.notch.band", async () => {
	const tool = await openEditor("chord.wav");
	await selectAll(tool);
	await tool.run("effect.notch-filter", { frequency: 100, q: 1 });
	const change = await componentChanges(tool, "chord.wav");
	expect(change(100), "100 Hz change").toBeLessThanOrEqual(-20);
	expect(Math.abs(change(5000)), "5,000 Hz change").toBeLessThan(1);
});
