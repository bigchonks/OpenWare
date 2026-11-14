import { expect, test } from "vitest";
import { openPdf } from "./support.ts";

// The commands of Undo, Redo and the page actions, which the bug's toolbar buttons run.
const ICON_ACTIONS = [
	"history.undo",
	"history.redo",
	"pages.rotate-left",
	"pages.rotate-right",
	"pages.delete",
	"pages.duplicate",
	"pages.insert-blank",
];

// Icons and tooltips do not show in a headless session, so this checks that every action is
// there and enabled in the bug's starting state.
test("pdf.workspace.bug-text-buttons", async () => {
	const tool = await openPdf();
	await tool.run("pages.select", { position: 1 });
	await tool.run("pages.rotate-right");
	await tool.run("pages.rotate-right");
	await tool.run("history.undo");
	await tool.run("pages.select", { position: 1 });
	expect(tool.state().pages[0]?.rotation).toBe(90);
	for (const command of ICON_ACTIONS) {
		expect(tool.commands(), `${command} is implemented`).toContain(command);
		expect(tool.state().disabled, `${command} is enabled`).not.toContain(command);
	}
});
