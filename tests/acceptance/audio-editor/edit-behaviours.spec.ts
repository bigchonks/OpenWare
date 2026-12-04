import { expect, test } from "@openware/e2e";
import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import {
	applyEffect,
	button,
	choose,
	clickAt,
	dialog,
	expectNear,
	expectSpans,
	exportAudio,
	focusTool,
	openWith,
	press,
	type Setting,
	type Span,
	selectAll,
	selectTime,
	setControls,
	spans,
	TOLERANCE,
	type Tool,
	trackButton,
	trackNames,
	visibleRange,
} from "./support.ts";

/** Sets controls on the Tracks Behaviors page of Preferences and presses OK. */
async function setBehaviours(tool: Tool, settings: Record<string, Setting>): Promise<void> {
	await choose(tool, "Edit", "Preferences");
	const window = dialog(tool, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages", exact: true })
		.getByRole("tab", { name: "Tracks Behaviors", exact: true })
		.click();
	const panel = window.getByRole("tabpanel", { name: "Tracks Behaviors", exact: true });
	await expect(panel).toBeVisible();
	await setControls(panel, settings);
	await button(window, "OK").click();
	await expect(window).toBeHidden();
}

const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance;

/** Expects a track's clips to match `expected` within `tolerance`, checking names where given. */
async function expectSpansAbout(
	tool: Tool,
	trackName: string,
	expected: (Omit<Span, "name"> & { name?: string })[],
	tolerance: number,
): Promise<void> {
	await expect
		.poll(
			async () => {
				const found = await spans(tool, trackName);
				return (
					found.length === expected.length &&
					found.every((span, i) => {
						const want = expected[i];
						return (
							want !== undefined &&
							(want.name === undefined || span.name === want.name) &&
							near(span.start, want.start, tolerance) &&
							near(span.end, want.end, tolerance)
						);
					})
				);
			},
			{ message: `${trackName} holds ${JSON.stringify(expected)} within ${tolerance} s` },
		)
		.toBe(true);
}

test("audio.edit-behaviours.select-all", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setBehaviours(tool, { "Select all audio if selection required": true });
	await applyEffect(tool, ["Effect", "Volume and Compression", "Amplify"], {
		"Amplification (dB)": -6,
	});
	await expect(dialog(tool, "No audio selected")).toHaveCount(0);
	await expect(tool.getByRole("alert")).toHaveCount(0);
	expectNear(peakDb(await exportAudio(page, tool)), -12.04, TOLERANCE.level, "peak");
});

test("audio.edit-behaviours.move-clips", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectAll(tool);
	await choose(tool, "Edit", "Audio Clips", "Detach at Silences");
	await expectSpans(tool, "gap", ["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
	await setBehaviours(tool, { "Editing a clip can move other clips": true });
	await clickAt(page, tool, { track: "gap", at: 0.25, clickCount: 2 });
	await choose(tool, "Edit", "Delete");
	await expectSpans(tool, "gap", ["gap, 0.000 to 0.500 s"]);
	expectNear(lengthSeconds(await exportAudio(page, tool)), 0.5, TOLERANCE.length, "length");
});

test("audio.edit-behaviours.new-clips", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setBehaviours(tool, { "Always paste audio as new clips": true });
	await press(page, tool, "ControlOrMeta+A", "ControlOrMeta+C");
	const [from, to] = await visibleRange(tool);
	await clickAt(page, tool, { track: "tone", at: 0.5 });
	await press(page, tool, "ControlOrMeta+V");
	await expectSpansAbout(
		tool,
		"tone",
		[
			{ name: "tone", start: 0, end: 0.5 },
			{ start: 0.5, end: 1.5 },
			{ name: "tone", start: 1.5, end: 2 },
		],
		(to - from) / 100,
	);
});

test("audio.edit-behaviours.type-label", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await setBehaviours(tool, { "Type to create a label": true });
	await selectTime(page, tool, { track: "tone", start: 0.2, end: 0.4 });
	await focusTool(tool);
	await page.keyboard.type("Go");
	await page.keyboard.press("Enter");
	await expect.poll(async () => (await trackNames(tool)).length).toBe(2);
	const [labelTrack = ""] = (await trackNames(tool)).filter((name) => name !== "tone");
	await expectSpans(tool, labelTrack, ["Go, 0.200 to 0.400 s"]);
});

test("audio.edit-behaviours.solo", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await setBehaviours(tool, { "Solo button": "Simple" });
	await trackButton(tool, "tone", "Solo").click();
	await trackButton(tool, "gap", "Solo").click();
	await expect(trackButton(tool, "gap", "Solo")).toHaveAttribute("aria-pressed", "true");
	await expect(trackButton(tool, "tone", "Solo")).not.toHaveAttribute("aria-pressed", "true");
});
