import { expect, test } from "vitest";
import {
	hundredths,
	labelSpans,
	makeGap,
	openFiles,
	random,
	selectAll,
	spanName,
	word,
} from "./support.ts";

test("audio.regular-labels.interval", async () => {
	const values = random("audio.regular-labels.interval");
	const gap = makeGap(values);
	const [numberOfLabels, labelInterval] = [values.int(2, 4), hundredths(values, 0.5, 0.8)];
	const made = word(values);
	const labelText = made[0]?.toUpperCase() + made.slice(1);
	const tool = await openFiles(gap.file);
	await selectAll(tool);
	await tool.run("tools.regular-interval-labels", {
		createLabelsBasedOn: "number-and-interval",
		numberOfLabels,
		labelInterval,
		labelText,
		minimumNumberOfDigitsInLabel: "2-after",
	});
	const index = tool.state().tracks.findIndex((track) => track.kind === "label");
	expect(index, "a label track").toBeGreaterThan(-1);
	expect(labelSpans(tool, index)).toEqual(
		Array.from({ length: numberOfLabels }, (_, i) => {
			const at = i * labelInterval;
			return spanName(`${labelText}${String(i + 1).padStart(2, "0")}`, at, at);
		}),
	);
});
