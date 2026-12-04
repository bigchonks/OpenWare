import { lengthSeconds } from "@openware/e2e/audio";
import {
	type App,
	choose,
	expect,
	expectNear,
	expectSelection,
	expectSpans,
	exportAudio,
	importEach,
	input,
	press,
	selectTime,
	setCursor,
	settle,
	spans,
	TOLERANCE,
	test,
	trackButton,
} from "./support.ts";

async function syncLockOn(app: App): Promise<void> {
	await choose(app, "Tracks", "Keep tracks synchronized (Sync-Lock)");
}

/** Adds a point label with Ctrl+B at a time on a track, typing its text. */
async function addPointLabel(
	app: App,
	label: { track: string; at: number; text: string },
): Promise<void> {
	await setCursor(app, { track: label.track, at: label.at });
	await press(app, "ControlOrMeta+B");
	await app.getByRole("textbox", { name: "Label text" }).waitFor("visible");
	await input.type(label.text);
	await input.press("Enter");
	await settle();
}

/** The end of the last clip on the `index`th tone track. */
async function trackEnd(app: App, index: number): Promise<number> {
	return Math.max(...(await spans(app, "tone", index)).map(({ end }) => end));
}

test("audio.sync-lock.labels", async ({ app }) => {
	await importEach(app, "tone.wav");
	await addPointLabel(app, { track: "tone", at: 0.8, text: "L1" });
	await expectSpans(app, "Labels 1", ["L1, 0.800 s"]);
	await syncLockOn(app);
	await selectTime(app, { track: "tone", start: 0.2, end: 0.4 });
	await press(app, "ControlOrMeta+X");
	await expectSpans(app, "Labels 1", ["L1, 0.600 s"]);
});

test("audio.sync-lock.audio", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	await syncLockOn(app);
	await selectTime(app, { track: "tone", start: 0.2, end: 0.4 });
	await press(app, "ControlOrMeta+K");
	for (const index of [0, 1]) {
		await expect
			.poll(() => trackEnd(app, index), { message: `the end of tone track ${index + 1}` })
			.toBeCloseTo(0.8, 3);
	}
	expectNear(lengthSeconds(await exportAudio(app)), 0.8, TOLERANCE.length, "the length");
});

test("audio.sync-lock.select", async ({ app }) => {
	await importEach(app, "tone.wav", "tone.wav");
	await syncLockOn(app);
	await selectTime(app, { track: "tone", start: 0.2, end: 0.4 });
	await press(app, "ControlOrMeta+Shift+Y");
	for (const index of [0, 1]) {
		await expect.poll(() => trackButton(app, "tone", "tone", index).isPressed()).toBe(true);
	}
	await expectSelection(app, 0.2, 0.4);
});
