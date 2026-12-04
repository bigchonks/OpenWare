import { expect, test } from "@openware/e2e";
import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import {
	button,
	choose,
	expectNear,
	expectSpans,
	exportAudio,
	openWith,
	selectTime,
	TOLERANCE,
	type Tool,
} from "./support.ts";

function editToolbar(tool: Tool): Locator {
	return tool.getByRole("toolbar", { name: "Edit", exact: true });
}

test("audio.remove-special.leave-gap", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	await choose(tool, "Edit", "Remove Special", "Delete and leave gap");
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.750 to 1.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.25, end: 0.75 }), "0.25 to 0.75 s is silent").toBe(true);
});

test("audio.remove-special.cut-gap", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0, end: 0.5 });
	await choose(tool, "Edit", "Remove Special", "Cut and leave gap");
	await expectSpans(tool, "tone", ["tone, 0.500 to 1.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 0.5 }), "the first half is silent").toBe(true);
});

test("audio.remove-special.silence", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0, end: 1 });
	await button(editToolbar(tool), "Silence audio selection").click();
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio), "the file is silent").toBe(true);
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
});

test("audio.remove-special.trim", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.25, end: 0.75 });
	await button(editToolbar(tool), "Trim audio outside selection").click();
	await expectSpans(tool, "tone", ["tone, 0.250 to 0.750 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 0.75, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 0.25 }), "the first 0.25 s is silent").toBe(true);
});
