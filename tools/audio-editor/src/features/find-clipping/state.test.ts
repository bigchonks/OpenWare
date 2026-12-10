import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

test("Find Clipping labels only the clipped runs the clips sound", async () => {
	const tool = createSession();
	const samples = new Float32Array(100).fill(1).map((x, i) => (i % 20 < 5 ? x : 0));
	addTrack("loud", 100, [samples], [{ name: "loud", start: 0, end: 0.5 }]);
	await tool.run("select.all");
	await tool.run("analyze.find-clipping", { startThreshold: 3 });
	const track = tool.state().tracks[1];
	const labels = track?.kind === "label" ? track.labels.map(({ start, end }) => [start, end]) : [];
	expect([track?.name, labels]).toEqual([
		"Clipping",
		[
			[0, 0.05],
			[0.2, 0.25],
			[0.4, 0.45],
		],
	]);
});
