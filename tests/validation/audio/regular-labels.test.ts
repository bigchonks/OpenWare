import { expect, test } from "vitest";
import { labelSpans, openEditor, selectAll } from "./support.ts";

test("audio.regular-labels.interval", async () => {
	const tool = await openEditor("gap.wav");
	await selectAll(tool);
	await tool.run("tools.regular-interval-labels", {
		createLabelsBasedOn: "number-and-interval",
		numberOfLabels: 3,
		labelInterval: 1,
		labelText: "Beat",
		minimumNumberOfDigitsInLabel: "2-after",
	});
	const index = tool.state().tracks.findIndex((track) => track.kind === "label");
	expect(index, "a label track").toBeGreaterThan(-1);
	expect(labelSpans(tool, index)).toEqual([
		"Beat01, 0.000 s",
		"Beat02, 1.000 s",
		"Beat03, 2.000 s",
	]);
});
