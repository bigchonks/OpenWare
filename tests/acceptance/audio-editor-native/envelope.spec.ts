import { peakDb } from "@openware/e2e/audio";
import type { NativeLocator } from "@openware/e2e/native";
import {
	type App,
	button,
	clickAt,
	expect,
	expectNear,
	exportAudio,
	importEach,
	input,
	pointAt,
	press,
	settle,
	TOLERANCE,
	test,
	waveform,
} from "./support.ts";

// Halfway between the top edge and the centre line, as a share of the waveform's height.
const HALFWAY = 0.25;

function toolButton(app: App, name: string): NativeLocator {
	return button(app.getByRole("toolbar", { name: "Tools" }), name);
}

/** Drags the tone track's envelope at a time from its top edge down to halfway. */
async function dragEnvelopeDown(app: App, seconds: number): Promise<void> {
	const content = waveform(app, "tone");
	await input.drag(
		await pointAt(app, content, seconds, "top"),
		await pointAt(app, content, seconds, HALFWAY),
	);
	await settle();
}

test("audio.envelope.one-point", async ({ app }) => {
	await importEach(app, "tone.wav");
	await press(app, "F2");
	await dragEnvelopeDown(app, 0.5);
	await expect.poll(() => toolButton(app, "Envelope Tool").isPressed()).toBe(true);
	const audio = await exportAudio(app);
	for (const span of ["first 10 %", "middle half", "last 10 %"] as const) {
		expectNear(peakDb(audio, span), -12, TOLERANCE.aboutLevel, `the peak of the ${span}`);
	}
});

test("audio.envelope.ramp", async ({ app }) => {
	await importEach(app, "tone.wav");
	await toolButton(app, "Envelope Tool").click();
	await expect.poll(() => toolButton(app, "Envelope Tool").isPressed()).toBe(true);
	await clickAt(app, { track: "tone", at: 0.25, height: "top" });
	await dragEnvelopeDown(app, 0.75);
	const audio = await exportAudio(app);
	expectNear(peakDb(audio, { start: 0, end: 0.2 }), -6.02, TOLERANCE.level, "the peak to 0.2 s");
	expectNear(
		peakDb(audio, { start: 0.8, end: 1 }),
		-12,
		TOLERANCE.aboutLevel,
		"the peak from 0.8 s",
	);
});
