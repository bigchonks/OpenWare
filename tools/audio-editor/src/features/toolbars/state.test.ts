import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

const FIRST_USE = [
	"Transport",
	"Tools",
	"Edit",
	"Playback Meter",
	"Play-at-Speed",
	"Selection",
	"Time",
	"Snapping",
	"Time Signature",
];
const toolbars = (tool: ReturnType<typeof createSession>) => tool.state().view.toolbars;

test("A restart keeps the toolbars and closes the project, a new session starts as on first use, and Reset Toolbars restores it", async () => {
	const tool = createSession();
	addTrack("voice", 100, [new Float32Array(100)]);
	await tool.run("view.toolbar", { toolbar: "Edit" });
	await tool.run("app.restart");
	expect(tool.state().tracks).toEqual([]);
	expect(toolbars(tool)).not.toContain("Edit");
	await tool.run("view.reset-toolbars");
	expect(toolbars(tool)).toEqual(FIRST_USE);
	await tool.run("view.toolbar", { toolbar: "Time", on: false });
	expect(toolbars(createSession())).toEqual(FIRST_USE);
});
