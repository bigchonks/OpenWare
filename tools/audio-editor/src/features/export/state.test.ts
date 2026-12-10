import { describe, expect, it } from "vitest";
import { addTrack, setProject } from "../../model/project.ts";
import { exportDefaults, exportFile } from "./state.ts";

describe("exportFile", () => {
	it("names the file after the first track and writes the project as 16-bit PCM", async () => {
		addTrack("tone", 44100, [new Float32Array(441)]);
		const file = await exportFile(exportDefaults());
		expect(file.name).toBe("tone.wav");
		expect(file.bytes.length).toBe(44 + 2 * 441);
	});

	it("writes only the selected time of the selected tracks for the selection range", async () => {
		setProject("selection", { start: 0, end: 0.002 });
		setProject("tracks", 0, "selected", true);
		const file = await exportFile({ ...exportDefaults(), range: "selection", encoding: "pcm24" });
		expect(file.bytes.length).toBe(44 + 3 * 88);
	});
});
