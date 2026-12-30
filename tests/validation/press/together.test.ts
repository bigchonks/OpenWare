import { expect, test } from "vitest";
import type { PressState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { share } from "../../harness/validation.ts";
import {
	expectNear,
	makeDocument,
	openFile,
	type Press,
	placeAtEnd,
	png,
	random,
	saveDocx,
	select,
	TOLERANCE,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { typeAtStart } from "./support-files.ts";

// Two people in one document are two sessions of the tool. Each works on its own, and `meet` has
// both take in what the other did, as Openware does while they work at the same moment.

/** The first test starts a process for each of the two. */
const TIME = { timeout: 60_000 };

async function together(id: string) {
	const values = random(id);
	const report = makeDocument(values);
	const pair = await share<PressState>(await openFile(report.file));
	const texts = report.paragraphs.map(({ text }) => text);
	return { values, texts, last: texts.length, ...pair };
}

async function typeAtEnd(tool: Press, paragraph: number, text: string): Promise<void> {
	await placeAtEnd(tool, paragraph);
	await tool.run("text.type", { text });
}

test("press.together.both", TIME, async () => {
	const { values, texts, last, one, other, meet } = await together("press.together.both");
	const typed = word(values);
	await typeAtStart(one, 1, `${typed} `);
	await typeAtEnd(other, last, "!");
	await meet();
	const expected = texts.with(0, `${typed} ${texts[0]}`).with(last - 1, `${texts[last - 1]}!`);
	for (const tool of [one, other]) {
		expect(textsIn(tool)).toEqual(expected);
		expect(textsIn(await saveDocx(tool))).toEqual(expected);
	}
});

test("press.together.paragraph", TIME, async () => {
	const { values, texts, one, other, meet } = await together("press.together.paragraph");
	const [before, after] = [word(values), word(values)];
	await typeAtStart(one, 1, `${before} `);
	await typeAtEnd(other, 1, ` and ${after}`);
	await meet();
	for (const tool of [one, other])
		expect(textAt(tool, 1)).toBe(`${before} ${texts[0]} and ${after}`);
});

test("press.together.cursor", TIME, async () => {
	const { values, texts, one, other, meet } = await together("press.together.cursor");
	const before = word(values);
	await placeAtEnd(one, 1);
	await typeAtStart(other, 1, `${before}\n`);
	await meet();
	await one.run("text.type", { text: "!" });
	expect(one.state().selection.cursor).toMatchObject({
		paragraph: 2,
		offset: `${texts[0]}!`.length,
	});
	await meet();
	for (const tool of [one, other])
		expect(textsIn(tool)).toEqual([before, `${texts[0]}!`, ...texts.slice(1)]);
});

test("press.together.undo", TIME, async () => {
	const { values, texts, last, one, other, meet } = await together("press.together.undo");
	const typed = word(values);
	const expectTexts = (first: string | undefined, when: string) => {
		for (const tool of [one, other]) {
			expect(textAt(tool, 1), when).toBe(first);
			expect(textAt(tool, last), when).toBe(`${texts[last - 1]}!`);
		}
	};
	await typeAtStart(one, 1, `${typed} `);
	await meet();
	await typeAtEnd(other, last, "!");
	await meet();
	expectTexts(`${typed} ${texts[0]}`, "after typing");
	expect(one.state().undo).toHaveLength(1);
	await one.run("edit.undo");
	await meet();
	expectTexts(texts[0], "after Ctrl+Z");
	await one.run("edit.redo");
	await meet();
	expectTexts(`${typed} ${texts[0]}`, "after Ctrl+Y");
});

test("press.together.pictures", TIME, async () => {
	const { last, one, other, meet } = await together("press.together.pictures");
	const added = [
		{ tool: one, paragraph: 1, width: 30 },
		{ tool: other, paragraph: last, width: 60 },
	];
	for (const { tool, paragraph, width } of added) {
		const picture = { name: "photo.png", bytes: png((width * 4) / 3, 40, () => "#2563EB") };
		await placeAtEnd(tool, paragraph);
		await tool.run("insert.pictures", { files: [picture] });
	}
	await meet();
	for (const tool of [one, other]) {
		const again = await openFile({ name: "again.docx", bytes: (await tool.save({})).bytes });
		for (const source of [tool, again]) {
			const pictures = source.state().objects.filter(({ kind }) => kind === "picture");
			expect(pictures).toHaveLength(2);
			for (const { paragraph, width } of added) {
				const shown = pictures.find(({ anchor }) => anchor.paragraph === paragraph);
				expect(shown, `the picture of paragraph ${paragraph}`).toBeDefined();
				expectNear(shown?.width ?? 0, width, TOLERANCE.length, "the picture's width");
			}
		}
	}
});

test("press.together.gone", TIME, async () => {
	const { values, texts, last, one, other, meet } = await together("press.together.gone");
	const typed = word(values);
	await placeAtEnd(one, last);
	await select(other, { paragraph: last });
	await other.run("text.delete");
	await meet();
	expect(one.state().problem).toBeNull();
	await one.run("text.type", { text: typed });
	await meet();
	for (const tool of [one, other]) expect(textsIn(tool)).toEqual(texts.with(last - 1, typed));
});
