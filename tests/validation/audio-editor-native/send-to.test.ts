import { existsSync, readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { decodeAudio, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { AudioSent } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	editorBeside,
	importAudio,
	importFiles,
	makeGap,
	makeTone,
	problemAfter,
	random,
	select,
} from "../audio/support.ts";

// The native editor writes the files it sends and starts the installed app with them
// (docs/platform.md, Files between apps). OPENWARE_HANDOFF_TEST makes openware_native::handoff write
// the app's id and the files to a file of the test's, with tabs between them, and start nothing.

test("audio.send-to.starts", async () => {
	const values = random("audio.send-to.starts");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const { tool, sent } = await editorBeside({ "wave-editor": [".wav", ".mp3"], notes: [".txt"] });
	await importFiles(tool, tone.file, gap.file);
	const one = (await tool.run("file.send-to", { app: "wave-editor" })) as AudioSent;
	const [file] = one.files;
	const path = file?.path ?? "";
	expect(basename(path), "the default file name of an export").toBe("tone.wav");
	expect(basename(dirname(dirname(path))), "the editor's handoff folder").toBe("handoff");
	const audio = await decodeAudio(new Uint8Array(readFileSync(path)));
	expect(lengthSeconds(audio), "its length in seconds").toBeCloseTo(gap.seconds, 2);

	await select(tool, 0, 0.5, [0, 1]);
	const both = (await tool.run("file.send-to", {
		app: "wave-editor",
		what: "tracks",
	})) as AudioSent;
	const paths = both.files.map((sentFile) => sentFile.path ?? "");
	expect(paths.map((each) => basename(each))).toEqual(["tone.wav", "gap.wav"]);
	expect(dirname(paths[0] ?? ""), "the files of one send share a folder").toBe(
		dirname(paths[1] ?? ""),
	);
	expect(dirname(paths[0] ?? ""), "each send has a folder of its own").not.toBe(dirname(path));
	for (const each of paths) expect(existsSync(each), `${each} was written`).toBe(true);

	const lines = readFileSync(sent, "utf8").trim().split("\n");
	expect(lines, "the app that was started, with its files, once for each send").toEqual([
		`wave-editor\t${path}`,
		`wave-editor\t${paths.join("\t")}`,
	]);
});

test("audio.send-to.unknown", async () => {
	const { tool, sent } = await editorBeside({ "wave-editor": [".wav"], reader: [".pdf"] });
	await importAudio(tool, "tone.wav");
	for (const app of ["notes", "reader"]) {
		const problem = await problemAfter(tool, () => tool.run("file.send-to", { app }));
		expect(problem, "the problem names the app").toContain(app);
	}
	expect(existsSync(sent), "no app was started").toBe(false);
});
