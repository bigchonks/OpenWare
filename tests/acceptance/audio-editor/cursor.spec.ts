import { expect, test } from "@openware/e2e";
import {
	choose,
	expectSpans,
	openWith,
	press,
	selectAll,
	selectionField,
	selectTime,
	setCursor,
	type Tool,
} from "./support.ts";

/** Expects the selection to be a cursor, both Selection toolbar fields reading `time`. */
async function expectCursor(tool: Tool, time: string): Promise<void> {
	await expect(selectionField(tool, "Selection start")).toHaveValue(time);
	await expect(selectionField(tool, "Selection end")).toHaveValue(time);
}

async function detachAtSilences(tool: Tool): Promise<void> {
	await selectAll(tool);
	await choose(tool, "Edit", "Audio Clips", "Detach at Silences");
	await expectSpans(tool, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
}

test("audio.cursor.jumps", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await setCursor(page, tool, { track: "gap", at: 0 });
	await press(page, tool, ".", ".");
	await expect(selectionField(tool, "Selection start")).toHaveValue("00:00:02.000");
	await press(page, tool, ",");
	await expect(selectionField(tool, "Selection start")).toHaveValue("00:00:01.000");
});

test("audio.cursor.track-ends", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await setCursor(page, tool, { track: "gap", at: 1 });
	await press(page, tool, "k");
	await expectCursor(tool, "00:00:03.000");
	await press(page, tool, "j");
	await expectCursor(tool, "00:00:00.000");
});

test("audio.cursor.boundaries", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await detachAtSilences(tool);
	await setCursor(page, tool, { track: "gap", at: 0 });
	await choose(tool, "Transport", "Cursor to", "Next Clip Boundary");
	await expectCursor(tool, "00:00:00.500");
	await choose(tool, "Transport", "Cursor to", "Next Clip Boundary");
	await expectCursor(tool, "00:00:02.500");
});

test("audio.cursor.collapse", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectTime(page, tool, { track: "gap", start: 1, end: 2 });
	await press(page, tool, "ArrowRight");
	await expectCursor(tool, "00:00:02.000");
});
