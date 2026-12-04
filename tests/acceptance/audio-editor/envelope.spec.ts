import { expect, test } from "@openware/e2e";
import { peakDb } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	button,
	clickAt,
	drag,
	expectNear,
	exportAudio,
	openWith,
	pointAt,
	press,
	TOLERANCE,
	type Tool,
	waveform,
} from "./support.ts";

// Halfway between the top edge and the centre line, as a share of the waveform's height.
const HALFWAY = 0.25;

function toolButton(tool: Tool, name: string) {
	return button(tool.getByRole("toolbar", { name: "Tools", exact: true }), name);
}

/** Drags the tone track's envelope at a time from its top edge down to halfway. */
async function dragEnvelopeDown(page: Page, tool: Tool, seconds: number): Promise<void> {
	const content = waveform(tool, "tone");
	await drag(
		page,
		await pointAt(tool, content, seconds, "top"),
		await pointAt(tool, content, seconds, HALFWAY),
	);
}

test("audio.envelope.one-point", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await press(page, tool, "F2");
	await dragEnvelopeDown(page, tool, 0.5);
	await expect(toolButton(tool, "Envelope Tool")).toHaveAttribute("aria-pressed", "true");
	const audio = await exportAudio(page, tool);
	for (const span of ["first 10 %", "middle half", "last 10 %"] as const) {
		expectNear(peakDb(audio, span), -12, TOLERANCE.aboutLevel, `the peak of the ${span}`);
	}
});

test("audio.envelope.ramp", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await toolButton(tool, "Envelope Tool").click();
	await clickAt(page, tool, { track: "tone", at: 0.25, height: "top" });
	await dragEnvelopeDown(page, tool, 0.75);
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio, { start: 0, end: 0.2 }), -6.02, TOLERANCE.level, "the peak to 0.2 s");
	expectNear(
		peakDb(audio, { start: 0.8, end: 1 }),
		-12,
		TOLERANCE.aboutLevel,
		"the peak from 0.8 s",
	);
});
