import { expect, test } from "vitest";
import { type Editor, emptyEditor } from "./support.ts";

const toolbars = (tool: Editor): readonly string[] => tool.state().view.toolbars;

test("audio.toolbars.show", async () => {
	const tool = await emptyEditor();
	expect(toolbars(tool)).not.toContain("Cut/Copy/Paste");
	await tool.run("view.toolbar", { toolbar: "Cut/Copy/Paste" });
	expect(toolbars(tool)).toContain("Cut/Copy/Paste");
});

test("audio.toolbars.reset", async () => {
	const tool = await emptyEditor();
	await tool.run("view.toolbar", { toolbar: "Edit" });
	await tool.run("view.toolbar", { toolbar: "Cut/Copy/Paste" });
	await tool.run("app.restart");
	expect(toolbars(tool), "after reopening").toContain("Cut/Copy/Paste");
	expect(toolbars(tool), "after reopening").not.toContain("Edit");
	await tool.run("view.reset-toolbars");
	expect(toolbars(tool), "after the reset").toContain("Edit");
	expect(toolbars(tool), "after the reset").not.toContain("Cut/Copy/Paste");
});
