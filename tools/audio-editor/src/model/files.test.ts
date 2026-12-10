import type { HeadlessFile } from "@openware/tool-sdk/headless";
import { createFakePlatform, fakeFile } from "@openware/tool-sdk/testing";
import { expect, test, vi } from "vitest";
import { chooseFiles, connectFiles } from "./files.ts";

/** A platform whose openware the choosers ask, and what the chooser for `accept` passes on. */
function choosing(options: Parameters<typeof createFakePlatform>[0] = {}) {
	const platform = createFakePlatform(options);
	connectFiles(platform.openware.files);
	const passed: HeadlessFile[][] = [];
	const choose = (accept: string) => chooseFiles(accept, (files) => passed.push(files));
	const opened = () => platform.calls.filter(({ method }) => method === "files.open");
	return { platform, passed, choose, opened };
}

/** Long enough for Openware to have answered a chooser. */
const answered = () => new Promise((done) => setTimeout(done, 20));

test("a chooser asks Openware for several files of its types and passes them on with their bytes", async () => {
	const { platform, passed, choose, opened } = choosing();
	platform.queueFiles(fakeFile("a.wav", new Uint8Array([1, 2, 3])), fakeFile("b.wav", "RIFF"));
	choose("audio/*,.wav");
	await vi.waitFor(() => expect(passed).toHaveLength(1));
	const listed = (passed[0] ?? []).map(({ name, bytes }) => [name, Array.from(bytes)]);
	expect(listed).toEqual([
		["a.wav", [1, 2, 3]],
		["b.wav", Array.from(new TextEncoder().encode("RIFF"))],
	]);
	expect(opened()).toEqual([
		{ method: "files.open", params: { accept: ["audio/*", ".wav"], multiple: true } },
	]);
});

test("choosing no file passes nothing on", async () => {
	const { passed, choose, opened } = choosing();
	choose(".txt");
	await vi.waitFor(() => expect(opened()).toHaveLength(1));
	await answered();
	expect(passed).toEqual([]);
});

test("a file another app handed over comes from the chooser that takes its type, without a choice", async () => {
	const { platform, passed, choose } = choosing();
	platform.offerFile(fakeFile("song.wav", "RIFF", "audio/wav"));
	choose(".mid,.midi,audio/*");
	await vi.waitFor(() => expect(passed).toHaveLength(1));
	const [song] = passed[0] ?? [];
	expect(song?.name).toBe("song.wav");
	expect(new TextDecoder().decode(song?.bytes)).toBe("RIFF");
});

test("an openware that does not let the tool open files passes nothing on", async () => {
	const { passed, choose } = choosing({ capabilities: ["files.save"] });
	choose(".wav");
	await answered();
	expect(passed).toEqual([]);
});
