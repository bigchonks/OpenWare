import { expect, test } from "vitest";
import type { AudioState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { platformOf, reopen, scratchReferences } from "../../harness/validation.ts";
import {
	clipSpans,
	emptyEditor,
	expectSameAudio,
	exported,
	hundredths,
	importFiles,
	makeGap,
	makeTone,
	openFiles,
	random,
	select,
	trackNames,
	word,
} from "../audio/support.ts";

// A session is reopened as the shell's sessions sidebar does it: a new session whose platform
// starts with the state the last one saved, and on the same device with the same scratch files.

test("audio.session.save", async () => {
	const values = random("audio.session.save");
	const name = word(values);
	const tone = makeTone(values, {}, `${name}.wav`);
	const start = hundredths(values, 0.15, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.2);
	const tool = await emptyEditor();
	await importFiles(tool, tone.file);
	const imported = await platformOf(tool);
	expect(imported.saves.at(-1)?.title, "the title after importing").toBe(name);

	await select(tool, start, end);
	const selected = await platformOf(tool);
	await tool.run("edit.delete");
	const deleted = await platformOf(tool);
	expect(deleted.saves.length, "a save after the deletion").toBeGreaterThan(selected.saves.length);
	expect(deleted.state, "the deletion changed the saved state").not.toEqual(selected.state);
	expect(deleted.saves.at(-1)?.title, "the title after the deletion").toBe(name);
	expect(scratchReferences(deleted, tone.file), "a scratch path holding the file").not.toEqual([]);
	expect(
		JSON.stringify(deleted.state).length,
		"the state's size, which holds no audio",
	).toBeLessThan(tone.file.bytes.length / 4);
});

test("audio.session.restore", async () => {
	const values = random("audio.session.restore");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const start = hundredths(values, 0.15, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file, gap.file);
	await select(tool, start, end);
	await tool.run("edit.delete");
	await select(tool, 0, gap.seconds, [1]);
	await tool.run("effect.amplify", { amplification: -6 });
	const clips = [clipSpans(tool, 0), clipSpans(tool, 1)];
	const before = await exported(tool);

	const again = await reopen<AudioState>(tool);
	expect(again.state().problem).toBeNull();
	expect(trackNames(again)).toEqual(["tone", "gap"]);
	expect([clipSpans(again, 0), clipSpans(again, 1)]).toEqual(clips);
	expectSameAudio(await exported(again), before);
});

test("audio.session.missing", async () => {
	const values = random("audio.session.missing");
	const tone = makeTone(values, {}, `${word(values)}.wav`);
	const tool = await openFiles(tone.file);
	const elsewhere = await reopen<AudioState>(tool, { scratch: {} });
	expect(elsewhere.state().problem ?? "").toContain(tone.file.name);
});
