import { expect, test } from "@openware/e2e";
import {
	choose,
	clickAt,
	dragAcross,
	expectSelection,
	expectSelectionAbout,
	expectSpans,
	exportAudio,
	openWith,
	press,
	selectAll,
	selectionField,
	selectTime,
	setCursor,
	type Tool,
	trackButton,
} from "./support.ts";

/** Expects the Selection toolbar to read `start` and `end` as shown, such as 00:00:00.200. */
async function expectFields(tool: Tool, start: string, end: string): Promise<void> {
	await expect(selectionField(tool, "Selection start")).toHaveValue(start);
	await expect(selectionField(tool, "Selection end")).toHaveValue(end);
}

async function detachAtSilences(tool: Tool): Promise<void> {
	await selectAll(tool);
	await choose(tool, "Edit", "Audio Clips", "Detach at Silences");
	await expectSpans(tool, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
}

test("audio.select-commands.all-tracks", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await dragAcross(page, tool, { track: "tone", from: 0.2, to: 0.8 });
	await press(page, tool, "ControlOrMeta+Shift+k");
	await expect(trackButton(tool, "tone", "tone")).toHaveAttribute("aria-pressed", "true");
	await expect(trackButton(tool, "gap", "gap")).toHaveAttribute("aria-pressed", "true");
	await expectSelectionAbout(tool, 0.2, 0.8);
});

test("audio.select-commands.to-ends", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await setCursor(page, tool, { track: "gap", at: 1 });
	await press(page, tool, "Shift+k");
	await expectFields(tool, "00:00:01.000", "00:00:03.000");
	await setCursor(page, tool, { track: "gap", at: 2 });
	await press(page, tool, "Shift+j");
	await expectFields(tool, "00:00:00.000", "00:00:02.000");
});

test("audio.select-commands.store", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectTime(page, tool, { track: "gap", start: 0.2, end: 0.4 });
	await choose(tool, "Select", "Region", "Store Selection");
	await press(page, tool, "ControlOrMeta+a");
	await expectSelection(tool, 0, 3);
	await choose(tool, "Select", "Region", "Retrieve Selection");
	await expectFields(tool, "00:00:00.200", "00:00:00.400");
});

test("audio.select-commands.zero", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.001, end: 0.5 });
	await press(page, tool, "z");
	const audio = await exportAudio(page, tool, { range: "Current selection" });
	const samples = audio.channels[0] ?? new Float32Array();
	expect(samples.length, "samples exported").toBeGreaterThan(0);
	expect(Math.abs(samples[0] ?? 1), "the first sample").toBeLessThanOrEqual(0.02);
	expect(Math.abs(samples.at(-1) ?? 1), "the last sample").toBeLessThanOrEqual(0.02);
});

test("audio.select-commands.next-clip", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await detachAtSilences(tool);
	await clickAt(page, tool, { track: "gap", at: 0.25, clickCount: 2 });
	await expectSelection(tool, 0, 0.5);
	await press(page, tool, "Alt+.");
	await expectFields(tool, "00:00:02.500", "00:00:03.000");
	await press(page, tool, "Alt+,");
	await expectFields(tool, "00:00:00.000", "00:00:00.500");
});
