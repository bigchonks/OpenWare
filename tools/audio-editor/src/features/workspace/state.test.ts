import { trackSession } from "@openware/tool-sdk/headless";
import { createFakePlatform, fakeFile } from "@openware/tool-sdk/testing";
import { expect, test, vi } from "vitest";
import { createSession } from "../../headless.ts";
import { connectSession } from "../../model/command.ts";
import { connectFiles } from "../../model/files.ts";
import { chooseAudio, importOffered } from "./state.ts";

/** A mono 16-bit WAV file at 8000 Hz holding `samples`. */
function wav(samples: number[]): Uint8Array {
	const view = new DataView(new ArrayBuffer(44 + 2 * samples.length));
	const bytes = new Uint8Array(view.buffer);
	bytes.set(new TextEncoder().encode("RIFF----WAVEfmt "));
	bytes.set(new TextEncoder().encode("data"), 36);
	view.setUint32(16, 16, true);
	view.setUint32(20, 1 + (1 << 16), true);
	view.setUint32(24, 8000, true);
	view.setUint32(32, 2 + 16 * 65536, true);
	view.setUint32(40, 2 * samples.length, true);
	for (const [i, sample] of samples.entries()) view.setInt16(44 + 2 * i, sample, true);
	return bytes;
}

/** The editor's session as its frame connects it, with Openware its choosers ask. */
function editor() {
	const tool = trackSession(createSession());
	connectSession(tool);
	const platform = createFakePlatform();
	connectFiles(platform.openware.files);
	const tracks = () => tool.state().tracks.map(({ name }) => name);
	const opened = () => platform.calls.filter(({ method }) => method === "files.open");
	return { tool, platform, tracks, opened };
}

/** Long enough for an offer to have been heard and answered. */
const settled = () => new Promise((done) => setTimeout(done, 20));

test("File > Import > Audio asks Openware for audio files and imports each as a track", async () => {
	const { platform, tracks, opened } = editor();
	platform.queueFiles(fakeFile("tone.wav", wav([1, 2])), fakeFile("beat.wav", wav([3])));
	chooseAudio();
	await vi.waitFor(() => expect(tracks()).toEqual(["tone", "beat"]));
	const [asked] = opened() as { params: { accept: string[]; multiple: boolean } }[];
	expect(asked?.params.multiple).toBe(true);
	expect(asked?.params.accept).toEqual(expect.arrayContaining(["audio/*", ".wav", ".flac"]));
});

test("audio another app hands over is imported at once, as Import > Audio imports it", async () => {
	const { tool, platform, tracks, opened } = editor();
	importOffered(platform.openware.files);
	platform.offerFile(fakeFile("song.wav", wav([1, 2, 3]), "audio/wav"));
	await vi.waitFor(() => expect(tracks()).toEqual(["song"]));
	expect(tool.state().history.steps.at(-1)?.name, "one step, as an import is").toBe("Import");
	expect(opened()).toHaveLength(1);
	// A type the browser does not name still counts by its extension.
	platform.offerFile(fakeFile("Second.FLAC", wav([4]), ""));
	await vi.waitFor(() => expect(tracks()).toEqual(["song", "Second"]));
});

test("a file that was handed over before the editor listened is imported once it does", async () => {
	const { platform, tracks } = editor();
	platform.offerFile(fakeFile("early.wav", wav([1]), "audio/wav"));
	await settled();
	expect(tracks()).toEqual([]);
	importOffered(platform.openware.files);
	await vi.waitFor(() => expect(tracks()).toEqual(["early"]));
});

test("a handed file that is no audio is left alone, and one that cannot be read is a problem", async () => {
	const { tool, platform, tracks, opened } = editor();
	importOffered(platform.openware.files);
	platform.offerFile(fakeFile("notes.txt", "plain text", "text/plain"));
	await settled();
	expect(opened(), "no chooser opens for a file the import does not take").toEqual([]);
	platform.offerFile(fakeFile("broken.wav", "not audio", "audio/wav"));
	await vi.waitFor(() =>
		expect(tool.state().problem).toBe("broken.wav is not a readable audio file."),
	);
	expect(tracks()).toEqual([]);
});
