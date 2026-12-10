import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

function withTone() {
	const tool = createSession();
	addTrack("tone", 10, [new Float32Array(10)]);
	return tool;
}
const labels = (tool: ReturnType<typeof createSession>, index: number) => {
	const track = tool.state().tracks[index];
	return track?.kind === "label"
		? track.labels.map(({ text, start, end }) => [text, start, end])
		: [];
};

test("labels go to the selected label track in time order, and label.set keeps that order", async () => {
	const tool = withTone();
	await tool.run("tracks.add-label");
	await tool.run("tracks.add-label");
	expect(tool.state().tracks.map((track) => track.name)).toEqual(["tone", "Labels 1", "Labels 2"]);
	await tool.run("select.time", { start: 0.5, end: 0.5, tracks: [2] });
	await tool.run("label.add", { text: "b" });
	await tool.run("select.time", { start: 0.1, end: 0.3 });
	await tool.run("label.add");
	expect(labels(tool, 2)).toEqual([
		["", 0.1, 0.3],
		["b", 0.5, 0.5],
	]);
	await tool.run("label.set", { track: 2, label: 0, text: "a", start: 0.9, end: 0.6 });
	expect(labels(tool, 2)).toEqual([
		["b", 0.5, 0.5],
		["a", 0.6, 0.9],
	]);
	expect(labels(tool, 1)).toEqual([]);
});
