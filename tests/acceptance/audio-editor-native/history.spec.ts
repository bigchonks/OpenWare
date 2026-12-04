import { lengthSeconds, sameSamples } from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	expectNear,
	expectSpans,
	exportAudio,
	fixtureAudio,
	importEach,
	menuItem,
	press,
	selectTime,
	TOLERANCE,
	test,
} from "./support.ts";

/** Selects a time range on the tone track and deletes it with Ctrl+K. */
async function deleteTime(app: App, start: number, end: number): Promise<void> {
	await selectTime(app, { track: "tone", start, end });
	await press(app, "ControlOrMeta+K");
}

/** The names of the open menu's items, in order. */
async function openMenuItems(app: App): Promise<string[]> {
	const menu = app.getByRole("menu").first();
	if ((await menu.count()) === 0) return [];
	return menu.getByRole(["menuitem", "menuitemcheckbox", "menuitemradio"]).names();
}

test("audio.history.undo", async ({ app }) => {
	await importEach(app, "tone.wav");
	await deleteTime(app, 0.25, 0.75);
	await expectSpans(app, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await press(app, "ControlOrMeta+Z");
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	const audio = await exportAudio(app);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(1);
	expect(
		sameSamples(audio.channels[0] ?? new Float32Array(), tone.channels[0] ?? new Float32Array()),
		"the export matches tone.wav sample for sample",
	).toBe(true);
});

test("audio.history.redo", async ({ app }) => {
	await importEach(app, "tone.wav");
	await deleteTime(app, 0.25, 0.75);
	await expectSpans(app, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await press(app, "ControlOrMeta+Z");
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	await press(app, "ControlOrMeta+Y");
	expectNear(lengthSeconds(await exportAudio(app)), 0.5, TOLERANCE.length, "length");
});

test("audio.history.names", async ({ app }) => {
	await importEach(app, "tone.wav");
	await deleteTime(app, 0.25, 0.75);
	await expectSpans(app, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	await button(app, "Edit").click();
	await expect.poll(async () => (await openMenuItems(app))[0]).toBe("Undo Delete");
	await menuItem(app, "Undo Delete").click();
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	await button(app, "Edit").click();
	await expect.poll(async () => (await openMenuItems(app))[1]).toBe("Redo Delete");
});

test("audio.history.jump", async ({ app }) => {
	await importEach(app, "tone.wav");
	await deleteTime(app, 0, 0.1);
	await expectSpans(app, "tone", ["tone, 0.000 to 0.900 s"]);
	await deleteTime(app, 0, 0.1);
	await expectSpans(app, "tone", ["tone, 0.000 to 0.800 s"]);
	await choose(app, "View", "History");
	const steps = dialog(app, "History")
		.getByRole("listbox", { name: "Manage history" })
		.getByRole("option");
	// Created new project, the import, and the two deletions.
	await expect.poll(() => steps.count()).toBe(4);
	await steps.nth(1).click();
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	await steps.last().click();
	await expectSpans(app, "tone", ["tone, 0.000 to 0.800 s"]);
});
