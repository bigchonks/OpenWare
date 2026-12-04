import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	choose,
	dragAcross,
	expect,
	expectSelectionAbout,
	expectSpans,
	expectVisibleRange,
	importEach,
	test,
} from "./support.ts";

function multiTool(app: App): NativeLocator {
	return button(app.getByRole("toolbar", { name: "Tools" }), "Multi-Tool");
}

/** Chooses the Multi-tool from the Tools toolbar. */
async function chooseMultiTool(app: App): Promise<void> {
	await multiTool(app).click();
	await expect.poll(() => multiTool(app).isPressed()).toBe(true);
}

test("audio.multi-tool.select", async ({ app }) => {
	await importEach(app, "tone.wav");
	await chooseMultiTool(app);
	await dragAcross(app, { track: "tone", from: 0.25, to: 0.75 });
	await expectSelectionAbout(app, 0.25, 0.75);
});

test("audio.multi-tool.move", async ({ app }) => {
	await importEach(app, "tone.wav");
	await choose(app, "View", "Zoom", "Zoom Out");
	await expectVisibleRange(app, 0, 2);
	await chooseMultiTool(app);
	await dragAcross(app, {
		track: "tone",
		from: 0.25,
		to: 0.75,
		modifiers: ["ControlOrMeta"],
	});
	await expectSpans(app, "tone", ["tone, 0.500 to 1.500 s"]);
});
