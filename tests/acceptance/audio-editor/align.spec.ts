import { expect, test } from "@openware/e2e";
import { lengthSeconds } from "@openware/e2e/audio";
import {
	choose,
	expectNear,
	expectSelection,
	expectSpans,
	expectTracks,
	exportAudio,
	openWith,
	selectAll,
	setCursor,
	TOLERANCE,
	trackButton,
} from "./support.ts";

test("audio.align.end-to-end", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "tone.wav");
	await selectAll(tool);
	await choose(tool, "Tracks", "Align Tracks", "Align End to End");
	await expectSpans(tool, "tone", ["tone, 1.000 to 2.000 s"], 1);
	expectNear(lengthSeconds(await exportAudio(page, tool)), 2, TOLERANCE.length, "the length");
});

test("audio.align.to-cursor", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await setCursor(page, tool, { track: "tone", at: 0.5 });
	await trackButton(tool, "gap", "gap").click({ modifiers: ["ControlOrMeta"] });
	for (const name of ["tone", "gap"]) {
		await expect(trackButton(tool, name, name)).toHaveAttribute("aria-pressed", "true");
	}
	await expectSelection(tool, 0.5, 0.5);
	await choose(tool, "Tracks", "Align Tracks", "Start to Cursor/Selection Start");
	await expectSpans(tool, "tone", ["tone, 0.500 to 1.500 s"]);
	await expectSpans(tool, "gap", ["gap, 0.500 to 3.500 s"]);
});

test("audio.align.sort", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "stereo.wav", "gap.wav");
	await choose(tool, "Tracks", "Sort Tracks", "By Name");
	await expectTracks(tool, ["gap", "stereo", "tone"]);
});
