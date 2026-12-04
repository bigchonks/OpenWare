import { flacComments, id3TextFrames, wavInfoTags } from "@openware/e2e/audio";
import {
	type App,
	button,
	choose,
	dialog,
	expect,
	exportFile,
	importEach,
	type Setting,
	setControls,
	test,
} from "./support.ts";

async function editMetadata(app: App, tags: Record<string, Setting>): Promise<void> {
	await choose(app, "Edit", "Metadata Editor");
	const window = dialog(app, "Edit Metadata Tags");
	await window.waitFor("visible");
	await setControls(window, tags);
	await button(window, "OK").click();
	await window.waitFor("hidden");
}

test("audio.metadata.wav", async ({ app }) => {
	await importEach(app, "tone.wav");
	await editMetadata(app, { "Artist Name": "Suite Fixtures", "Track Title": "Tone" });
	const tags = wavInfoTags((await exportFile(app)).bytes);
	expect(tags.IART).toBe("Suite Fixtures");
	expect(tags.INAM).toBe("Tone");
});

test("audio.metadata.formats", async ({ app }) => {
	await importEach(app, "tone.wav");
	await editMetadata(app, { "Artist Name": "Suite Fixtures" });
	const flac = await exportFile(app, { format: "FLAC Files" });
	const mp3 = await exportFile(app, { format: "MP3 Files" });
	expect(flacComments(flac.bytes).ARTIST).toBe("Suite Fixtures");
	expect(id3TextFrames(mp3.bytes).TPE1).toBe("Suite Fixtures");
});
