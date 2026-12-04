import {
	type Audio,
	isSilent,
	lengthSeconds,
	onsets,
	sameSamples,
	zeroCrossingFrequency,
} from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	dragAcross,
	expect,
	expectNear,
	expectSpans,
	expectTracks,
	expectVisibleRange,
	exportAudio,
	fixtureAudio,
	importEach,
	input,
	selectAll,
	settle,
	TOLERANCE,
	test,
	track,
	visibleRange,
	waveform,
} from "./support.ts";

/** Zooms out from the fitted 1 s project until the Timeline reads 0.000 to 4.000 s. */
async function zoomOutToFourSeconds(app: App): Promise<void> {
	await choose(app, "View", "Zoom", "Zoom Out");
	await choose(app, "View", "Zoom", "Zoom Out");
	await expectVisibleRange(app, 0, 4);
}

async function detachAtSilences(app: App): Promise<void> {
	await selectAll(app);
	await choose(app, "Edit", "Audio Clips", "Detach at Silences");
	await expectSpans(app, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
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
async function dragTitleBar(app: App, move: ClipDrag): Promise<void> {
	const index = move.index ?? 0;
	const clip = track(app, move.track, index).getByRole("group", { name: move.clip });
	const clipBox = await clip.boundingBox();
	const menu = await button(clip, "Clip menu").boundingBox();
	const roomLeft = menu.x - clipBox.x;
	const roomRight = clipBox.x + clipBox.width - (menu.x + menu.width);
	const x = roomLeft >= roomRight ? clipBox.x + roomLeft / 2 : menu.x + menu.width + roomRight / 2;
	const y = menu.y + menu.height / 2;
	const content = await waveform(app, move.track, index).boundingBox();
	const target = await waveform(app, move.track, move.ontoIndex ?? index).boundingBox();
	const [start, end] = await visibleRange(app);
	const dx = (move.by * content.width) / (end - start);
	await input.drag({ x, y }, { x: x + dx, y: y + target.y - content.y });
	await settle();
}

async function matchesFixture(audio: Audio, name: string): Promise<boolean> {
	const fixture = await fixtureAudio(name);
	return (
		audio.sampleRate === fixture.sampleRate &&
		audio.channels.length === fixture.channels.length &&
		fixture.channels.every((data, i) => sameSamples(audio.channels[i] ?? new Float32Array(), data))
	);
}

test("audio.clip-move.drag", async ({ app }) => {
	await importEach(app, "tone.wav");
	await zoomOutToFourSeconds(app);
	await dragTitleBar(app, { track: "tone", clip: "tone, 0.000 to 1.000 s", by: 1 });
	await expectSpans(app, "tone", ["tone, 1.000 to 2.000 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 1 }), "the first second is silent").toBe(true);
});

test("audio.clip-move.no-overlap", async ({ app }) => {
	await importEach(app, "gap.wav");
	await detachAtSilences(app);
	await dragTitleBar(app, { track: "gap", clip: "gap, 2.500 to 3.000 s", by: -2.25 });
	await expectSpans(app, "gap", ["gap, 0.000 to 0.500 s", "gap, 0.500 to 1.000 s"]);
	expectNear(lengthSeconds(await exportAudio(app)), 1, TOLERANCE.length, "length");
});

test("audio.clip-move.trim", async ({ app }) => {
	await importEach(app, "tone.wav");
	await choose(app, "View", "Zoom", "Zoom Out");
	await expectVisibleRange(app, 0, 2);
	await dragAcross(app, { track: "tone", from: 1, to: 0.5, height: "upper" });
	await expectSpans(app, "tone", ["tone, 0.000 to 0.500 s"]);
	const first = await exportAudio(app);
	expectNear(lengthSeconds(first), 0.5, TOLERANCE.length, "first length");
	await dragAcross(app, { track: "tone", from: 0.5, to: 1, height: "upper" });
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
	const second = await exportAudio(app);
	expect(await matchesFixture(second, "tone.wav"), "the second file matches tone.wav").toBe(true);
});

test("audio.clip-move.stretch", async ({ app }) => {
	await importEach(app, "tone.wav");
	await zoomOutToFourSeconds(app);
	await dragAcross(app, { track: "tone", from: 1, to: 2, height: "upper", modifiers: ["Alt"] });
	await expectSpans(app, "tone", ["tone, 0.000 to 2.000 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		440,
		440 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});

test("audio.clip-move.trim-blank", async ({ app }) => {
	await importEach(app, "tone.wav");
	await zoomOutToFourSeconds(app);
	await dragTitleBar(app, { track: "tone", clip: "tone, 0.000 to 1.000 s", by: 1 });
	await expectSpans(app, "tone", ["tone, 1.000 to 2.000 s"]);
	const audio = await exportAudio(app, { trimBlank: true });
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(onsets(audio)[0] ?? Number.POSITIVE_INFINITY, 0, TOLERANCE.length, "first sound");
	expectNear(
		zeroCrossingFrequency(audio, "first 10 %"),
		440,
		440 * TOLERANCE.frequency,
		"frequency of the first 10 %",
	);
});

test("audio.clip-move.other-track", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	await zoomOutToFourSeconds(app);
	await dragTitleBar(app, {
		track: "tone",
		index: 1,
		clip: "tone, 0.000 to 1.000 s",
		by: 1,
		ontoIndex: 0,
	});
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s", "tone, 1.000 to 2.000 s"], 0);
	await expectTracks(app, ["tone", "tone"]);
	await expectSpans(app, "tone", [], 1);
});
