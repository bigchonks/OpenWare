import { expect, test } from "vitest";
import {
	dialogSettings,
	expectCursor,
	expectSettings,
	type MadeWord,
	makeDocument,
	makeLine,
	makeShapes,
	openFile,
	openFixture,
	type Press,
	place,
	random,
	select,
	textsIn,
} from "./support.ts";
import { disabledOf } from "./support-review.ts";

const advance = (tool: Press, words: number) => tool.run("review.read-aloud-advance", { words });

/** Expects the reading to be at a word of a body paragraph. */
function expectReading(tool: Press, paragraph: number, at: MadeWord, playing = true): void {
	const { text, start, end } = at;
	expect(tool.state().readAloud).toMatchObject({
		...{ playing, paragraph, in: null },
		...{ word: text, start, end },
	});
}

test("press.read-aloud.start", async () => {
	const values = random("press.read-aloud.start");
	const report = makeDocument(values);
	const at = values.int(1, 6);
	const first = report.word(3, at);
	const cursor = first.start + values.int(1, 4);
	const tool = await openFile(report.file);
	await place(tool, 3, cursor);
	await tool.run("review.read-aloud");
	expectReading(tool, 3, first);
	await advance(tool, 2);
	expectReading(tool, 3, report.word(3, at + 2));
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expectCursor(tool, 3, cursor);
});

test("press.read-aloud.paragraphs", async () => {
	const values = random("press.read-aloud.paragraphs");
	const report = makeDocument(values);
	const at = values.int(2, 6);
	const tool = await openFile(report.file);
	await place(tool, 3, report.word(3, at).start + 1);
	await tool.run("review.read-aloud");
	await advance(tool, 1);
	expectReading(tool, 3, report.word(3, at + 1));
	await tool.run("review.read-aloud-next");
	expectReading(tool, 4, report.word(4, 1));
	await tool.run("review.read-aloud-previous");
	expectReading(tool, 3, report.word(3, 1));
	await tool.run("review.read-aloud-previous");
	expectReading(tool, 2, report.word(2, 1));
});

test("press.read-aloud.pause", async () => {
	const values = random("press.read-aloud.pause");
	const report = makeDocument(values);
	const at = values.int(1, 6);
	const tool = await openFile(report.file);
	await place(tool, 3, report.word(3, at).start + 1);
	await tool.run("review.read-aloud");
	await tool.run("review.read-aloud-play", { on: false });
	await advance(tool, 2);
	expectReading(tool, 3, report.word(3, at), false);
	await tool.run("review.read-aloud-play", { on: true });
	await advance(tool, 1);
	expectReading(tool, 3, report.word(3, at + 1));
});

test("press.read-aloud.selection", async () => {
	const values = random("press.read-aloud.selection");
	const line = makeLine(values);
	const at = values.int(1, 5);
	const [first, last] = [line.word(1, at), line.word(1, at + 1)];
	const tool = await openFile(line.file);
	await select(tool, { paragraph: 1, start: first.start, end: last.end });
	await tool.run("review.read-aloud");
	expectReading(tool, 1, first);
	await advance(tool, 1);
	expectReading(tool, 1, last);
	await advance(tool, 1);
	expect(tool.state().readAloud).toBeNull();
});

test("press.read-aloud.text-box", async () => {
	const tool = await openFile(makeShapes(random("press.read-aloud.text-box")).file);
	await place(tool, 1, 0, { object: "Text Box 3" });
	expect(disabledOf(tool, "review.read-aloud")).toEqual(["review.read-aloud"]);
	await tool.run("review.read-aloud").catch(() => undefined);
	expect(tool.state().readAloud).toBeNull();
});

test("press.read-aloud.settings", async () => {
	const tool = await openFixture("fox.docx");
	await expectSettings(tool, "press.read-aloud");
	expect(await dialogSettings(tool, "review.read-aloud-settings")).toMatchObject({ speed: 0 });
});
