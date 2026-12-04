import { expect, test } from "@openware/e2e";
import type { Locator } from "@playwright/test";
import {
	clickAt,
	drag,
	dragAcross,
	expectSelection,
	expectSelectionAbout,
	openWith,
	pointAt,
	press,
	readSelection,
	selectionField,
	selectTime,
	setControl,
	trackButton,
	typeTime,
	waveform,
} from "./support.ts";

async function expectPressed(control: Locator, pressed: boolean): Promise<void> {
	await expect(control).toHaveAttribute("aria-pressed", String(pressed));
}

test("audio.selection.drag", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await dragAcross(page, tool, { track: "tone", from: 0.25, to: 0.75 });
	await expectPressed(trackButton(tool, "tone", "tone"), true);
	await expectSelectionAbout(tool, 0.25, 0.75);
});

test("audio.selection.shift-click", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await clickAt(page, tool, { track: "tone", at: 0.25 });
	await clickAt(page, tool, { track: "tone", at: 0.75, modifiers: ["Shift"] });
	await expectSelectionAbout(tool, 0.25, 0.75);
});

test("audio.selection.typed", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await clickAt(page, tool, { track: "tone", at: 0.1 });
	await typeTime(tool, "Selection start", 0.2);
	await typeTime(tool, "Selection end", 0.6);
	await expect(selectionField(tool, "Selection start")).toHaveValue("00:00:00.200");
	await expect(selectionField(tool, "Selection end")).toHaveValue("00:00:00.600");
	await expectPressed(trackButton(tool, "tone", "tone"), true);
});

test("audio.selection.tracks", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await drag(
		page,
		await pointAt(tool, waveform(tool, "tone"), 0.2),
		await pointAt(tool, waveform(tool, "gap"), 0.8),
	);
	await expectPressed(trackButton(tool, "tone", "tone"), true);
	await expectPressed(trackButton(tool, "gap", "gap"), true);
	await expectSelectionAbout(tool, 0.2, 0.8);
	const [start, end] = await readSelection(tool);
	await trackButton(tool, "gap", "gap").click({ modifiers: ["ControlOrMeta"] });
	await expectPressed(trackButton(tool, "tone", "tone"), true);
	await expectPressed(trackButton(tool, "gap", "gap"), false);
	await expectSelection(tool, start, end);
});

test("audio.selection.all", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await press(page, tool, "ControlOrMeta+a");
	await expectPressed(trackButton(tool, "tone", "tone"), true);
	await expectPressed(trackButton(tool, "gap", "gap"), true);
	await expect(selectionField(tool, "Selection start")).toHaveValue("00:00:00.000");
	await expect(selectionField(tool, "Selection end")).toHaveValue("00:00:03.000");
});

test("audio.selection.mode", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	const toolbar = tool.getByRole("toolbar", { name: "Selection", exact: true });
	await setControl(toolbar, "Selection mode", "Start and Length");
	await expect(selectionField(tool, "Selection start")).toHaveValue("00:00:00.250");
	await expect(selectionField(tool, "Selection length")).toHaveValue("00:00:00.500");
	await expect(selectionField(tool, "Selection end")).toHaveCount(0);
});
