import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { resetHistory } from "../../model/history.ts";
import { addTrack, project } from "../../model/project.ts";

const clipEnd = () => project.tracks[0]?.clips[0]?.end;

describe("history.go", () => {
	it("undoes or redoes to the step chosen", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)]);
		resetHistory("Imported tone.wav");
		for (let i = 0; i < 2; i++) {
			await tool.run("select.time", { start: 0, end: 0.2, tracks: [0] });
			await tool.run("edit.delete");
		}
		await tool.run("history.go", { step: 0 });
		expect(clipEnd()).toBe(1);
		await tool.run("history.go", { step: 2 });
		expect(clipEnd()).toBeCloseTo(0.6);
		expect(tool.state().history.current).toBe(2);
	});
});
