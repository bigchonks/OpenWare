import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

/** One second at 1000 Hz with a burst of a 100 Hz tone at 0.2 s and a quieter one at 0.6 s. */
function bursts(): Float32Array {
	const level = (i: number) => (i >= 200 && i < 300 ? 0.8 : i >= 600 && i < 700 ? 0.4 : 0);
	return Float32Array.from({ length: 1000 }, (_, i) => level(i) * Math.sin((2 * Math.PI * i) / 10));
}

test("Beat Finder labels each burst louder than its share of the peak B, on a new label track", async () => {
	const tool = createSession();
	addTrack("drums", 1000, [bursts()]);
	await tool.run("select.all");
	await tool.run("analyze.beat-finder", { thresholdPercentage: 40 });
	const track = tool.state().tracks[1];
	expect(track?.name).toBe("Labels 1");
	const labels = track?.kind === "label" ? track.labels : [];
	expect(labels.map(({ text, start }) => [text, Math.round(start * 100) / 100])).toEqual([
		["B", 0.2],
		["B", 0.6],
	]);
	const quiet = await tool.run("analyze.beat-finder", { thresholdPercentage: 100 });
	expect(quiet).toEqual({ message: "No beats were found." });
});
