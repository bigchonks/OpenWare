import { expect, test } from "@openware/e2e";
import type { Locator } from "@playwright/test";
import {
	background,
	button,
	chooseFiles,
	chooseFilesFromMenu,
	expectNear,
	expectSpans,
	expectStatus,
	expectTracks,
	expectVisibleRange,
	importAudio,
	openEditor,
	openWith,
	type Picture,
	picture,
	pixel,
	trackArea,
	trackButton,
	waveform,
} from "./support.ts";

async function expectPressed(control: Locator, pressed: boolean): Promise<void> {
	await expect(control).toHaveAttribute("aria-pressed", String(pressed));
}

/** The top and bottom of what is drawn within shares of a picture's width and height, as shares of its height. */
function drawnExtent(
	image: Picture,
	[left, right]: [number, number],
	[upper, lower]: [number, number],
): { top: number; bottom: number } | undefined {
	const back = background(image);
	let top = image.height;
	let bottom = -1;
	for (let x = Math.round(left * image.width); x < Math.round(right * image.width); x++) {
		for (let y = Math.round(upper * image.height); y < Math.round(lower * image.height); y++) {
			const colour = pixel(image, x, y);
			if (Math.hypot(...colour.map((value, i) => value - (back[i] ?? 0))) > 60) {
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
		}
	}
	return bottom < 0 ? undefined : { top: top / image.height, bottom: bottom / image.height };
}

test("audio.workspace.import", async ({ page }) => {
	const tool = await openEditor(page);
	await importAudio(page, tool, "tone.wav");
	await expectTracks(tool, ["tone"]);
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"]);
	await expectPressed(trackButton(tool, "tone", "tone"), false);
	await expectVisibleRange(tool, 0, 1);
	await expectStatus(tool, "Stopped.");
});

test("audio.workspace.start", async ({ page }) => {
	const tool = await openEditor(page);
	await chooseFiles(page, button(trackArea(tool), "Import audio"), ["gap.wav"]);
	await expectTracks(tool, ["gap"]);
	await expectSpans(tool, "gap", ["gap, 0.000 to 3.000 s"]);
});

test("audio.workspace.several", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await importAudio(page, tool, "stereo.wav", "gap.wav");
	await expectTracks(tool, ["tone", "stereo", "gap"]);
	const image = await picture(page, waveform(tool, "stereo"));
	const left = drawnExtent(image, [0.1, 0.9], [0.02, 0.45]);
	const right = drawnExtent(image, [0.1, 0.9], [0.55, 0.98]);
	expect(left, "the upper row draws the left channel").toBeDefined();
	expect(right, "the lower row draws the right channel").toBeDefined();
	expectNear(((left?.top ?? 0) + (left?.bottom ?? 0)) / 2, 0.25, 0.06, "centre of the upper row");
	expectNear(((right?.top ?? 0) + (right?.bottom ?? 0)) / 2, 0.75, 0.06, "centre of the lower row");
});

test("audio.workspace.invalid", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFilesFromMenu(page, tool, ["notes.txt"], ["File", "Import", "Audio"]);
	await expect(tool.getByRole("alert")).toContainText("notes.txt");
	await expectTracks(tool, ["tone"]);
});
