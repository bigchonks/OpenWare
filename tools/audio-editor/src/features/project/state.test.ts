import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { pushState } from "../../model/history.ts";
import { addTrack } from "../../model/project.ts";

describe("project commands", () => {
	it("ask before discarding unsaved changes, and do as the answer says", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)]);
		pushState("Imported tone.wav", "Import");
		await expect(tool.run("file.new")).rejects.toThrow("Save changes to tone?");
		await tool.run("file.new", { unsaved: "cancel" });
		expect(tool.state().tracks).toHaveLength(1);
		await tool.run("file.close", { unsaved: "discard" });
		expect(tool.state().tracks).toHaveLength(0);
	});

	it("save the project as one file that opens again", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)]);
		const saved = await tool.save({ format: "project" });
		expect(saved.name).toBe("tone.audioproj");
		await tool.run("file.new");
		await tool.open([saved]);
		expect(tool.state().project).toMatchObject({ name: "tone", modified: false });
		expect(tool.state().tracks.map((track) => track.name)).toEqual(["tone"]);
	});
});
