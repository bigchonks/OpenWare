import { expect, test } from "@openware/e2e";
import {
	choose,
	dragAcross,
	expectSelection,
	openWith,
	setControl,
	setControls,
	type Tool,
} from "./support.ts";

function snapping(tool: Tool) {
	return tool.getByRole("toolbar", { name: "Snapping", exact: true });
}

test("audio.snapping.seconds", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await setControls(snapping(tool), { Snap: true, "Snap to": "Seconds" });
	await dragAcross(page, tool, { track: "gap", from: 0.9, to: 2.2 });
	await expectSelection(tool, 1, 2);
});

test("audio.snapping.prior", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await setControl(snapping(tool), "Snap to", "Seconds");
	await choose(tool, "View", "Extra Menus");
	await choose(tool, "Extra", "Selection", "Snap-To Prior");
	await expect(snapping(tool).getByRole("checkbox", { name: "Snap", exact: true })).toBeChecked();
	await dragAcross(page, tool, { track: "gap", from: 0.9, to: 2.2 });
	await expectSelection(tool, 0, 2);
});
