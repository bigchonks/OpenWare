import { expect, test } from "@openware/e2e";
import { lengthSeconds } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	drag,
	expectNear,
	expectSelection,
	expectSpans,
	expectStatus,
	expectTracks,
	exportAudio,
	openWith,
	pointAt,
	press,
	type Span,
	selectAll,
	selectTime,
	setCursor,
	spans,
	TOLERANCE,
	type Tool,
	track,
	trackButton,
	trackNames,
	typeTime,
	waveform,
} from "./support.ts";

/** Types into the label text a new label opens for typing, then presses Enter. */
async function typeLabel(page: Page, tool: Tool, text: string): Promise<void> {
	await expect(tool.getByRole("textbox", { name: "Label text", exact: true })).toBeFocused();
	await page.keyboard.type(text);
	await page.keyboard.press("Enter");
}

/** Adds a label at the selection with Ctrl+B and types its text. */
async function addLabel(page: Page, tool: Tool, text: string): Promise<void> {
	await press(page, tool, "ControlOrMeta+b");
	await typeLabel(page, tool, text);
}

async function expectSelected(tool: Tool, name: string, selected: boolean): Promise<void> {
	await expect(trackButton(tool, name, name)).toHaveAttribute("aria-pressed", String(selected));
}

/** The first clip or label named `name` on any track. */
async function findSpan(tool: Tool, name: string): Promise<Span | undefined> {
	for (const trackName of await trackNames(tool)) {
		const found = (await spans(tool, trackName)).find((span) => span.name === name);
		if (found !== undefined) return found;
	}
	return undefined;
}

test("audio.labels.add", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.2, end: 0.4 });
	await press(page, tool, "ControlOrMeta+b");
	await typeLabel(page, tool, "Intro");
	await expectTracks(tool, ["tone", "Labels 1"]);
	await expectSpans(tool, "Labels 1", ["Intro, 0.200 to 0.400 s"]);
});

test("audio.labels.point", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.5 });
	await press(page, tool, "ControlOrMeta+b");
	await typeLabel(page, tool, "Mark");
	await expectSpans(tool, "Labels 1", ["Mark, 0.500 s"]);
});

test("audio.labels.drag", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.5 });
	await addLabel(page, tool, "Mark");
	const label = await track(tool, "Labels 1")
		.getByRole("group", { name: "Mark, 0.500 s", exact: true })
		.boundingBox();
	if (label === null) throw new Error("the label Mark is not visible");
	const y = label.y + label.height - 3;
	const from = await pointAt(tool, waveform(tool, "tone"), 0.5);
	const to = await pointAt(tool, waveform(tool, "tone"), 0.7);
	await drag(page, { x: from.x, y }, { x: to.x, y });
	await expectSpans(tool, "Labels 1", ["Mark, 0.700 s"]);
});

test("audio.labels.cut-with", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.8 });
	await addLabel(page, tool, "L1");
	await selectAll(tool);
	await typeTime(tool, "Selection start", 0.2);
	await typeTime(tool, "Selection end", 0.4);
	await expectSelection(tool, 0.2, 0.4);
	await expectSelected(tool, "tone", true);
	await expectSelected(tool, "Labels 1", true);
	await press(page, tool, "ControlOrMeta+x");
	await expectSpans(tool, "Labels 1", ["L1, 0.600 s"]);
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.200 s", "tone, 0.200 to 0.800 s"]);
	expectNear(lengthSeconds(await exportAudio(page, tool)), 0.8, TOLERANCE.length, "length");
});

test("audio.labels.cut-without", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setCursor(page, tool, { track: "tone", at: 0.8 });
	await addLabel(page, tool, "L1");
	await selectTime(page, tool, { track: "tone", start: 0.2, end: 0.4 });
	await expectSelected(tool, "Labels 1", false);
	await press(page, tool, "ControlOrMeta+x");
	await expect.poll(async () => (await spans(tool, "tone")).at(-1)?.end).toBe(0.8);
	await expectSpans(tool, "Labels 1", ["L1, 0.800 s"]);
});

test("audio.labels.next", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectTime(page, tool, { track: "tone", start: 0.2, end: 0.4 });
	await addLabel(page, tool, "Intro");
	await setCursor(page, tool, { track: "tone", at: 0.7 });
	await trackButton(tool, "Labels 1", "Labels 1").click({ modifiers: ["ControlOrMeta"] });
	await addLabel(page, tool, "Mark");
	await expectSpans(tool, "Labels 1", ["Intro, 0.200 to 0.400 s", "Mark, 0.700 s"]);
	await setCursor(page, tool, { track: "tone", at: 0 });
	await press(page, tool, "Alt+ArrowRight");
	await expectSelection(tool, 0.2, 0.4);
	await press(page, tool, "Alt+ArrowRight");
	await expectSelection(tool, 0.7, 0.7);
	await press(page, tool, "Alt+ArrowLeft");
	await expectSelection(tool, 0.2, 0.4);
});

test("audio.labels.while-playing", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await press(page, tool, "Space");
	await expectStatus(tool, "Playing.");
	await page.waitForTimeout(1000);
	await press(page, tool, "ControlOrMeta+m");
	await typeLabel(page, tool, "Here");
	await expect.poll(async () => (await findSpan(tool, "Here")) !== undefined).toBe(true);
	const label = (await findSpan(tool, "Here")) as Span;
	expect(label.start, "the label's start").toBeGreaterThanOrEqual(0.8);
	expect(label.end, "the label's end").toBeLessThanOrEqual(1.5);
});
