import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

type CloudFile = { id: string; name: string };
const trackNames = (tool: ReturnType<typeof createSession>) =>
	tool.state().tracks.map(({ name }) => name);

test("Save To Cloud keeps the project file in the session's own cloud, saved, and Open From Cloud opens it", async () => {
	const tool = createSession();
	addTrack("voice", 100, [new Float32Array(100)]);
	await tool.run("track.gain", { track: 0, gain: -3 });
	const saved = (await tool.run("file.save-to-cloud")) as CloudFile;
	expect(saved.name).toMatch(/\.audioproj$/);
	expect(tool.state().project.modified).toBe(false);
	await tool.run("file.new");
	expect(trackNames(tool)).toEqual([]);
	await tool.run("file.open-from-cloud", { id: saved.id });
	expect(trackNames(tool)).toEqual(["voice"]);
	const again = (await tool.run("file.save-to-cloud")) as CloudFile;
	expect(again.id, "saving the same project again overwrites its file").toBe(saved.id);
});
