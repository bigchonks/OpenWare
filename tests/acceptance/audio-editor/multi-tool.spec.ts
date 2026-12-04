import { test } from "@openware/e2e";
import {
	button,
	choose,
	dragAcross,
	expectSelectionAbout,
	expectSpans,
	expectVisibleRange,
	openWith,
	type Tool,
} from "./support.ts";

function multiTool(tool: Tool) {
	return button(tool.getByRole("toolbar", { name: "Tools", exact: true }), "Multi-Tool");
}

test("audio.multi-tool.select", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await multiTool(tool).click();
	await dragAcross(page, tool, { track: "tone", from: 0.25, to: 0.75 });
	await expectSelectionAbout(tool, 0.25, 0.75);
});

test("audio.multi-tool.move", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await choose(tool, "View", "Zoom", "Zoom Out");
	await expectVisibleRange(tool, 0, 2);
	await multiTool(tool).click();
	await dragAcross(page, tool, {
		track: "tone",
		from: 0.25,
		to: 0.75,
		modifiers: ["ControlOrMeta"],
	});
	await expectSpans(tool, "tone", ["tone, 0.500 to 1.500 s"]);
});
