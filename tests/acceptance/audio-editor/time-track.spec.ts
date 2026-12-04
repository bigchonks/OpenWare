import { expect, test } from "@openware/e2e";
import { lengthSeconds, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	choose,
	drag,
	expectNear,
	expectTracks,
	exportAudio,
	fixtureAudio,
	openWith,
	pointAt,
	TOLERANCE,
	type Tool,
	track,
	trackButton,
} from "./support.ts";

/** Where the speed line sits at 100 %, as a share of the height from the top of a 50 % to 200 % scale. */
const LINE_AT_100 = (200 - 100) / (200 - 50);

async function openWithTimeTrack(page: Page): Promise<Tool> {
	const tool = await openWith(page, "tone.wav");
	await choose(tool, "Tracks", "Add New", "Time Track");
	await expect(track(tool, "Time Track")).toBeVisible();
	return tool;
}

/** Drags the time track's line at 0.5 s from 100 % up to the top of the track, 200 %. */
async function speedUpToTop(page: Page, tool: Tool): Promise<void> {
	const content = track(tool, "Time Track");
	const start = await pointAt(tool, content, 0.5, LINE_AT_100);
	const end = await pointAt(tool, content, 0.5, 0);
	await drag(page, start, end);
}

test("audio.time-track.faster", async ({ page }) => {
	const tool = await openWithTimeTrack(page);
	await speedUpToTop(page, tool);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 0.5, 0.5 * TOLERANCE.aboutLength, "length");
	expectNear(zeroCrossingFrequency(audio), 880, 880 * TOLERANCE.aboutFrequency, "frequency");
});

test("audio.time-track.removed", async ({ page }) => {
	const tool = await openWithTimeTrack(page);
	await speedUpToTop(page, tool);
	await trackButton(tool, "Time Track", "Delete track").click();
	await expectTracks(tool, ["tone"]);
	const audio = await exportAudio(page, tool);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(tone.channels.length);
	expect(sameSamples(audio.channels[0] as Float32Array, tone.channels[0] as Float32Array)).toBe(
		true,
	);
});
