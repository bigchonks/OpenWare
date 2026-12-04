import { isSilent, lengthSeconds, sameSamples } from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	clickAt,
	expect,
	expectNear,
	expectSpans,
	exportAudio,
	fixtureAudio,
	importEach,
	menuItem,
	press,
	setCursor,
	TOLERANCE,
	test,
	track,
} from "./support.ts";

/** Selects all of gap.wav and detaches it at silences. */
async function detachGap(app: App): Promise<void> {
	await press(app, "ControlOrMeta+A");
	await choose(app, "Edit", "Audio Clips", "Detach at Silences");
}

test("audio.clips.split", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.5 });
	await press(app, "ControlOrMeta+I");
	await expectSpans(app, "tone", ["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	const audio = await exportAudio(app);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(1);
	expect(
		sameSamples(audio.channels[0] ?? new Float32Array(), tone.channels[0] ?? new Float32Array()),
		"the export matches tone.wav sample for sample",
	).toBe(true);
});

test("audio.clips.join", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.5 });
	await press(app, "ControlOrMeta+I");
	await expectSpans(app, "tone", ["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	await press(app, "ControlOrMeta+A", "ControlOrMeta+J");
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"]);
});

test("audio.clips.detach", async ({ app }) => {
	await importEach(app, "gap.wav");
	await detachGap(app);
	await expectSpans(app, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
});

test("audio.clips.delete-clip", async ({ app }) => {
	await importEach(app, "gap.wav");
	await detachGap(app);
	await expectSpans(app, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
	await clickAt(app, { track: "gap", at: 0.25, clickCount: 2 });
	await press(app, "ControlOrMeta+K");
	await expectSpans(app, "gap", ["gap, 2.500 to 3.000 s"]);
	const audio = await exportAudio(app);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 2.5 }), "the first 2.5 s is silent").toBe(true);
});

test("audio.clips.rename", async ({ app }) => {
	await importEach(app, "tone.wav");
	await clickAt(app, { track: "tone", at: 0.5, clickCount: 2 });
	await press(app, "ControlOrMeta+F2");
	const name = app.getByRole("textbox", { name: "Clip name" });
	await name.waitFor("visible");
	await name.fill("Intro");
	await expectSpans(app, "tone", ["Intro, 0.000 to 1.000 s"]);
});

test("audio.clips.menu", async ({ app }) => {
	await importEach(app, "tone.wav");
	await setCursor(app, { track: "tone", at: 0.25 });
	const clip = track(app, "tone").getByRole("group", { name: "tone, 0.000 to 1.000 s" });
	await button(clip, "Clip menu").click();
	await menuItem(app, "Split Clip").click();
	await expectSpans(app, "tone", ["tone, 0.000 to 0.250 s", "tone, 0.250 to 1.000 s"]);
});
