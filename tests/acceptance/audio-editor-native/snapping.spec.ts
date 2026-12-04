import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	choose,
	dragAcross,
	expect,
	expectSelection,
	importEach,
	setControl,
	setControls,
	test,
} from "./support.ts";

function snapping(app: App): NativeLocator {
	return app.getByRole("toolbar", { name: "Snapping" });
}

test("audio.snapping.seconds", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setControls(snapping(app), { Snap: true, "Snap to": "Seconds" });
	await dragAcross(app, { track: "gap", from: 0.9, to: 2.2 });
	await expectSelection(app, 1, 2);
});

test("audio.snapping.prior", async ({ app }) => {
	await importEach(app, "gap.wav");
	await setControl(snapping(app), "Snap to", "Seconds");
	await choose(app, "View", "Extra Menus");
	await choose(app, "Extra", "Selection", "Snap-To Prior");
	await expect
		.poll(() => snapping(app).getByRole("checkbox", { name: "Snap" }).isChecked())
		.toBe(true);
	await dragAcross(app, { track: "gap", from: 0.9, to: 2.2 });
	await expectSelection(app, 0, 2);
});
