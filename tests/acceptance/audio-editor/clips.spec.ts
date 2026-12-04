import { expect, test } from "@openware/e2e";
import { isSilent, lengthSeconds, sameSamples } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	button,
	choose,
	clickAt,
	expectNear,
	expectSpans,
	exportAudio,
	fixtureAudio,
	menuItem,
	openWith,
	press,
	setCursor,
	TOLERANCE,
	type Tool,
	track,
} from "./support.ts";

/** Selects all of gap.wav and detaches it at silences. */
async function detachGap(page: Page, tool: Tool): Promise<void> {
	await press(page, tool, "ControlOrMeta+a");
	await choose(tool, "Edit", "Audio Clips", "Detach at Silences");
}

test("audio.clips.split", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.5 });
	await press(page, tool, "ControlOrMeta+i");
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	const audio = await exportAudio(page, tool);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(1);
	expect(
		sameSamples(audio.channels[0] ?? new Float32Array(), tone.channels[0] ?? new Float32Array()),
		"the export matches tone.wav sample for sample",
	).toBe(true);
});

test("audio.clips.join", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.5 });
	await press(page, tool, "ControlOrMeta+i");
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	await press(page, tool, "ControlOrMeta+a", "ControlOrMeta+j");
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
});

test("audio.clips.detach", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await detachGap(page, tool);
	await expectSpans(tool, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
});

test("audio.clips.delete-clip", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await detachGap(page, tool);
	await expectSpans(tool, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
	await clickAt(page, tool, { track: "gap", at: 0.25, clickCount: 2 });
	await press(page, tool, "ControlOrMeta+k");
	await expectSpans(tool, "gap", ["gap, 2.500 to 3.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 2.5 }), "the first 2.5 s is silent").toBe(true);
});

test("audio.clips.rename", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await clickAt(page, tool, { track: "tone", at: 0.5, clickCount: 2 });
	await press(page, tool, "ControlOrMeta+F2");
	const name = tool.getByRole("textbox", { name: "Clip name", exact: true });
	await name.fill("Intro");
	await name.press("Enter");
	await expectSpans(tool, "tone", ["Intro, 0.000 to 1.000 s"]);
});

test("audio.clips.menu", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.25 });
	const clip = track(tool, "tone").getByRole("group", {
		name: "tone, 0.000 to 1.000 s",
		exact: true,
	});
	await button(clip, "Clip menu").click();
	await menuItem(tool, "Split Clip").click();
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 1.000 s"]);
});
