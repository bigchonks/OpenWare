import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addLabelTrack, addTrack, project } from "../../model/project.ts";

const starts = () => project.tracks.map((track) => (track.labels ?? track.clips)[0]?.start);

describe("align and sort tracks", () => {
	it("align a label track with the audio, moving the selection along while asked to", async () => {
		const tool = createSession();
		addTrack("tone", 100, [new Float32Array(100)]);
		addLabelTrack("Labels 1", [{ text: "Mark", start: 0.5, end: 0.5 }]);
		await tool.run("select.all");
		await tool.run("tracks.move-selection-with-tracks");
		expect(tool.state()).toMatchObject({ moveSelectionWithTracks: true });
		await tool.run("select.time", { start: 0.25, end: 0.25 });
		await tool.run("tracks.align-start-to-selection-end");
		expect(starts()).toEqual([0.25, 0.25]);
		expect(tool.state().selection).toMatchObject({ start: 0.5, end: 0.5 });
		expect(tool.state().history.steps.at(-1)?.name).toBe("Align Start to Selection End");
	});
});
