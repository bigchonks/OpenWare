import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

test("Regular Interval Labels numbers its labels before the text by default, once for all tracks", async () => {
	const tool = createSession();
	addTrack("a", 10, [new Float32Array(40)]);
	addTrack("b", 10, [new Float32Array(40)]);
	await tool.run("select.all");
	await tool.run("tools.regular-interval-labels", { numberOfLabels: 2, labelInterval: 1.5 });
	await tool.run("tools.regular-interval-labels", {
		...{ createLabelsBasedOn: "number-of-labels", numberOfLabels: 3, lengthOfLabelRegion: 1 },
		...{ minimumNumberOfDigitsInLabel: "none", labelText: "Part" },
	});
	const labels = tool.state().tracks.flatMap((track) => (track.kind === "label" ? [track] : []));
	expect(labels.map((track) => [track.name, track.labels])).toEqual([
		["Labels 1", [0, 1.5].map((start, i) => ({ text: `0${i + 1}Label`, start, end: start }))],
		["Labels 2", [0, 1.5, 3].map((start) => ({ text: "Part", start, end: start + 1 }))],
	]);
});
