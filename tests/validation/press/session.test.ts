import { expect, test } from "vitest";
import type { PressObject, PressState } from "../../../packages/tool-sdk/src/headless/index.ts";
import { platformOf, reopen, scratchReferences } from "../../harness/validation.ts";
import {
	expectNear,
	makeDocument,
	makeLine,
	newDocument,
	objectNamed,
	openFile,
	placeAtEnd,
	png,
	random,
	saveDocx,
	select,
	stylesIn,
	TOLERANCE,
	tableAt,
	tableTexts,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { saveQuestion, typeAtStart } from "./support-files.ts";

// A session is reopened as the shell's sessions sidebar does it: a new session whose platform
// starts with the state the last one saved, and on the same device with the same scratch files.

test("press.session.save", async () => {
	const values = random("press.session.save");
	const report = makeDocument(values);
	const typed = word(values);
	const tool = await newDocument();
	const fresh = await platformOf(tool);
	await tool.open([report.file]);
	const opened = await platformOf(tool);
	expect(opened.saves.length, "a save after opening").toBeGreaterThan(fresh.saves.length);
	expect(opened.saves.at(-1)?.title, "the title after opening").toBe(report.file.name);
	await typeAtStart(tool, 1, `${typed} `);
	const changed = await platformOf(tool);
	expect(changed.saves.length, "a save after typing").toBeGreaterThan(opened.saves.length);
	expect(changed.saves.at(-1)?.title, "the title after typing").toBe(report.file.name);
	const again = await reopen<PressState>(tool);
	expect(textAt(again, 1)).toBe(`${typed} ${report.paragraph(1).text}`);
});

test("press.session.restore", async () => {
	const report = makeDocument(random("press.session.restore"));
	const texts = report.paragraphs.filter(({ number }) => number !== 5).map(({ text }) => text);
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 5, start: 0, to: 6, end: 0 });
	await tool.run("text.delete");
	const again = await reopen<PressState>(tool);
	expect(again.state().problem).toBeNull();
	expect(again.state().document.name).toBe(report.file.name);
	expect(textsIn(again)).toEqual(texts);
	expect(stylesIn(again)).toEqual(stylesIn(tool));
	expect(tableTexts(tableAt(again, 1))).toEqual(report.table);
	await expect(again.run("file.new")).rejects.toThrow(saveQuestion(report.file.name));
	const [before, after] = [await saveDocx(tool), await saveDocx(again)];
	expect(textsIn(after)).toEqual(textsIn(before));
	expect(tableTexts(tableAt(after, 1))).toEqual(tableTexts(tableAt(before, 1)));
});

test("press.session.pictures", async () => {
	const values = random("press.session.pictures");
	const line = makeLine(values);
	// Noise, so the file's bytes cannot shrink: a state holding them would be as large as they are.
	const [width, height] = [values.int(480, 600), values.int(360, 480)];
	const picture = {
		name: `${word(values).toLowerCase()}.png`,
		bytes: png(width, height, () => `#${values.int(0, 0xffffff).toString(16).padStart(6, "0")}`),
	};
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await tool.run("insert.pictures", { files: [picture] });
	const { anchor } = objectNamed(tool, "Picture 1");
	const record = await platformOf(tool);
	expect(scratchReferences(record, picture), "a scratch path holding the picture").not.toEqual([]);
	expect(
		JSON.stringify(record.state).length,
		"the state's size, which holds none of the picture's bytes",
	).toBeLessThan(picture.bytes.length / 2);

	const expectPicture = (shown: PressObject) => {
		expect(shown.anchor).toEqual(anchor);
		expectNear(shown.width, width * 0.75, TOLERANCE.length, "the picture's width");
		expectNear(shown.height, height * 0.75, TOLERANCE.length, "the picture's height");
	};
	const same = await reopen<PressState>(tool);
	expect(same.state().problem).toBeNull();
	expectPicture(objectNamed(same, "Picture 1"));

	const bytes = Buffer.from(picture.bytes);
	const others = Object.entries(record.scratch).filter(([, file]) => !bytes.equals(file));
	const elsewhere = await reopen<PressState>(tool, { scratch: Object.fromEntries(others) });
	expect(elsewhere.state().problem).toBe(`${picture.name} is not on this device.`);
	expectPicture(objectNamed(elsewhere, "Picture 1"));
});
