import { expect, test } from "@openware/e2e";
import { midiNotes } from "@openware/e2e/audio";
import type { Locator, Page } from "@playwright/test";
import {
	choose,
	chooseFilesFromMenu,
	chooseFromTrackMenu,
	expectNear,
	expectTracks,
	openEditor,
	savedAfter,
	TOLERANCE,
	type Tool,
	track,
} from "./support.ts";

async function openWithMelody(page: Page): Promise<Tool> {
	const tool = await openEditor(page);
	await chooseFilesFromMenu(page, tool, ["melody.mid"], ["File", "Import", "MIDI"]);
	await expectTracks(tool, ["melody"]);
	return tool;
}

function notes(tool: Tool): Locator {
	return track(tool, "melody")
		.getByRole("list", { name: "Notes", exact: true })
		.getByRole("listitem");
}

test("audio.note-tracks.import", async ({ page }) => {
	const tool = await openWithMelody(page);
	await expect(notes(tool)).toHaveCount(1);
	await expect(notes(tool).first()).toHaveAccessibleName("C4, 0.000 to 0.500 s");
});

test("audio.note-tracks.export", async ({ page }) => {
	const tool = await openWithMelody(page);
	await chooseFromTrackMenu(tool, "melody", ["Up Octave"]);
	await expect(notes(tool)).toHaveCount(1);
	await expect(notes(tool).first()).toHaveAccessibleName("C5, 0.000 to 0.500 s");
	const file = await savedAfter(page, () => choose(tool, "File", "Export Other", "Export MIDI"));
	const saved = midiNotes(file.bytes);
	expect(saved).toHaveLength(1);
	expect(saved[0]?.note).toBe(72);
	expectNear(saved[0]?.start ?? Number.NaN, 0, TOLERANCE.length, "note start");
	expectNear(saved[0]?.end ?? Number.NaN, 0.5, TOLERANCE.length, "note end");
});
