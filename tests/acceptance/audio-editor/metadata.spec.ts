import { expect, test } from "@openware/e2e";
import { flacComments, id3TextFrames, wavInfoTags } from "@openware/e2e/audio";
import {
	button,
	choose,
	dialog,
	exportFile,
	openWith,
	type Setting,
	setControls,
	type Tool,
} from "./support.ts";

async function editMetadata(tool: Tool, tags: Record<string, Setting>): Promise<void> {
	await choose(tool, "Edit", "Metadata Editor");
	const window = dialog(tool, "Edit Metadata Tags");
	await expect(window).toBeVisible();
	await setControls(window, tags);
	await button(window, "OK").click();
	await expect(window).toBeHidden();
}

test("audio.metadata.wav", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await editMetadata(tool, { "Artist Name": "Suite Fixtures", "Track Title": "Tone" });
	const tags = wavInfoTags((await exportFile(page, tool)).bytes);
	expect(tags.IART).toBe("Suite Fixtures");
	expect(tags.INAM).toBe("Tone");
});

test("audio.metadata.formats", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await editMetadata(tool, { "Artist Name": "Suite Fixtures" });
	const flac = await exportFile(page, tool, { format: "FLAC Files" });
	const mp3 = await exportFile(page, tool, { format: "MP3 Files" });
	expect(flacComments(flac.bytes).ARTIST).toBe("Suite Fixtures");
	expect(id3TextFrames(mp3.bytes).TPE1).toBe("Suite Fixtures");
});
