import { expect, test } from "@openware/e2e";
import {
	type Audio,
	isSilent,
	lengthSeconds,
	onsets,
	sameSamples,
	zeroCrossingFrequency,
} from "@openware/e2e/audio";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	drag,
	dragAcross,
	expectNear,
	expectSpans,
	expectTracks,
	expectVisibleRange,
	exportAudio,
	fixtureAudio,
	openWith,
	selectAll,
	TOLERANCE,
	type Tool,
	track,
	visibleRange,
	waveform,
} from "./support.ts";

async function box(
	locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
	const found = await locator.boundingBox();
	if (found === null) throw new Error(`${locator} is not visible`);
	return found;
}

/** Zooms out from the fitted 1 s project until the Timeline reads 0.000 to 4.000 s. */
async function zoomOutToFourSeconds(tool: Tool): Promise<void> {
	await choose(tool, "View", "Zoom", "Zoom Out");
	await choose(tool, "View", "Zoom", "Zoom Out");
	await expectVisibleRange(tool, 0, 4);
}

async function detachAtSilences(tool: Tool): Promise<void> {
	await selectAll(tool);
	await choose(tool, "Edit", "Audio Clips", "Detach at Silences");
	await expectSpans(tool, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
}

interface ClipDrag {
	track: string;
	/** Picks among tracks that share the name, in project order. */
	index?: number;
	/** The clip's accessible name, such as "tone, 0.000 to 1.000 s". */
	clip: string;
	/** How far to move the clip in seconds; negative moves it left. */
	by: number;
	/** The index among tracks named `track` to drop the clip on, when it moves to another track. */
	ontoIndex?: number;
}

/** Drags a clip by its title bar, at the height of its Clip menu button and clear of it. */
async function dragTitleBar(page: Page, tool: Tool, move: ClipDrag): Promise<void> {
	const index = move.index ?? 0;
	const clip = track(tool, move.track, index).getByRole("group", { name: move.clip, exact: true });
	const clipBox = await box(clip);
	const menu = await box(button(clip, "Clip menu"));
	const roomLeft = menu.x - clipBox.x;
	const roomRight = clipBox.x + clipBox.width - (menu.x + menu.width);
	const x = roomLeft >= roomRight ? clipBox.x + roomLeft / 2 : menu.x + menu.width + roomRight / 2;
	const y = menu.y + menu.height / 2;
	const content = await box(waveform(tool, move.track, index));
	const target = await box(waveform(tool, move.track, move.ontoIndex ?? index));
	const [start, end] = await visibleRange(tool);
	const dx = (move.by * content.width) / (end - start);
	await drag(page, { x, y }, { x: x + dx, y: y + target.y - content.y });
}

async function matchesFixture(audio: Audio, name: string): Promise<boolean> {
	const fixture = await fixtureAudio(name);
	return (
		audio.sampleRate === fixture.sampleRate &&
		audio.channels.length === fixture.channels.length &&
		fixture.channels.every((data, i) => sameSamples(audio.channels[i] ?? new Float32Array(), data))
	);
}

test("audio.clip-move.drag", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await zoomOutToFourSeconds(tool);
	await dragTitleBar(page, tool, { track: "tone", clip: "tone, 0.000 to 1.000 s", by: 1 });
	await expectSpans(tool, "tone", ["tone, 1.000 to 2.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 1 }), "the first second is silent").toBe(true);
});

test("audio.clip-move.no-overlap", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await detachAtSilences(tool);
	await dragTitleBar(page, tool, { track: "gap", clip: "gap, 2.500 to 3.000 s", by: -2.25 });
	await expectSpans(tool, "gap", ["gap, 0.000 to 0.500 s", "gap, 0.500 to 1.000 s"]);
	expectNear(lengthSeconds(await exportAudio(page, tool)), 1, TOLERANCE.length, "length");
});

test("audio.clip-move.trim", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await choose(tool, "View", "Zoom", "Zoom Out");
	await expectVisibleRange(tool, 0, 2);
	await dragAcross(page, tool, { track: "tone", from: 1, to: 0.5, height: "upper" });
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.500 s"]);
	const first = await exportAudio(page, tool);
	expectNear(lengthSeconds(first), 0.5, TOLERANCE.length, "first length");
	await dragAcross(page, tool, { track: "tone", from: 0.5, to: 1, height: "upper" });
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	const second = await exportAudio(page, tool);
	expect(await matchesFixture(second, "tone.wav"), "the second file matches tone.wav").toBe(true);
});

test("audio.clip-move.stretch", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await zoomOutToFourSeconds(tool);
	await dragAcross(page, tool, {
		track: "tone",
		from: 1,
		to: 2,
		height: "upper",
		modifiers: ["Alt"],
	});
	await expectSpans(tool, "tone", ["tone, 0.000 to 2.000 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		440,
		440 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});

test("audio.clip-move.trim-blank", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await zoomOutToFourSeconds(tool);
	await dragTitleBar(page, tool, { track: "tone", clip: "tone, 0.000 to 1.000 s", by: 1 });
	await expectSpans(tool, "tone", ["tone, 1.000 to 2.000 s"]);
	const audio = await exportAudio(page, tool, { trimBlank: true });
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(onsets(audio)[0] ?? Number.POSITIVE_INFINITY, 0, TOLERANCE.length, "first sound");
	expectNear(
		zeroCrossingFrequency(audio, "first 10 %"),
		440,
		440 * TOLERANCE.frequency,
		"frequency of the first 10 %",
	);
});

test("audio.clip-move.other-track", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "tone.wav");
	await zoomOutToFourSeconds(tool);
	await dragTitleBar(page, tool, {
		track: "tone",
		index: 1,
		clip: "tone, 0.000 to 1.000 s",
		by: 1,
		ontoIndex: 0,
	});
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s", "tone, 1.000 to 2.000 s"], 0);
	await expectTracks(tool, ["tone", "tone"]);
	await expectSpans(tool, "tone", [], 1);
});
