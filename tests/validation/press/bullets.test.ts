import { expect, test } from "vitest";
import {
	type Docx,
	descendants,
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	fixture,
	makeDocument,
	makeLine,
	openFile,
	paragraphAt,
	paragraphsIn,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	select,
	TOLERANCE,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { labelsOf, levelOf, numberingPart, numIdOf } from "./support-paragraph.ts";

test("press.bullets.apply", async () => {
	const tool = await openFile(makeLine(random("press.bullets.apply")).file);
	await place(tool, 1);
	await tool.run("paragraph.bullets");
	expect(paragraphAt(tool, 1)).toMatchObject({
		...{ style: "List Paragraph", list: { label: "•", level: 1 } },
	});
	const level = levelOf(await saveDocx(tool), 1);
	expect(level).toMatchObject({ format: "bullet", left: 36, hanging: 18 });
	await tool.run("paragraph.bullets");
	expect(paragraphAt(tool, 1)).toMatchObject({ style: "Normal", list: null });
});

test("press.bullets.levels-saved", async () => {
	const tool = await openFile(makeLine(random("press.bullets.levels-saved")).file);
	await place(tool, 1);
	await tool.run("paragraph.bullets", { style: "Tick Bullets" });
	expect(labelsOf(tool, 1)).toEqual(["✓"]);
	const docx = await saveDocx(tool);
	const numId = numIdOf(docx, 1);
	const kind = find(docx.numbering.abstract(numId), "w:multiLevelType");
	expect(kind?.attributes["w:val"]).toBe("hybridMultilevel");
	const levels = docx.numbering.levels(numId);
	const repeated = ["\uF0B7", "o", "\uF0A7"];
	const expected = Array.from({ length: 9 }, (_, index) => ({
		...{ format: "bullet", text: index === 0 ? "\uF0FC" : repeated[index % 3] },
		...{ left: 36 * (index + 1), hanging: 18 },
	}));
	expect(
		levels.map(({ format, text, left, hanging }) => ({ format, text, left, hanging })),
	).toEqual(expected);
	expect(levels[0]?.font).toBe("Wingdings");
});

test("press.bullets.whole-list", async () => {
	const tool = await openFile(makeDocument(random("press.bullets.whole-list")).file);
	await place(tool, 8, 1);
	await tool.run("paragraph.bullets", { style: "Star Bullets" });
	expect(labelsOf(tool, 6, 7, 8, 9, 10)).toEqual([null, "❖", "❖", "❖", null]);
	await select(tool, { paragraph: 9, start: 0 });
	await tool.run("paragraph.bullets");
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["❖", "❖", null]);
	expect(paragraphAt(tool, 9).style).toBe("Normal");
});

test("press.bullets.enter", async () => {
	const values = random("press.bullets.enter");
	const report = makeDocument(values);
	const added = word(values);
	const tool = await openFile(report.file);
	await placeAtEnd(tool, 9);
	await tool.run("text.type", { text: "\n" });
	await tool.run("text.type", { text: added });
	await tool.run("text.type", { text: "\n" });
	expect(textsIn(tool).slice(8, 11)).toEqual([report.paragraph(9).text, added, ""]);
	expect(labelsOf(tool, 9, 10, 11)).toEqual(["•", "•", "•"]);
	const docx = await saveDocx(tool);
	expect(numIdOf(docx, 10)).toBe(numIdOf(docx, 9));
	await tool.run("text.type", { text: "\n" });
	expect(labelsOf(tool, 9, 10, 11)).toEqual(["•", "•", null]);
	expect(paragraphAt(tool, 11).style).toBe("Normal");
	expect(textAt(tool, 11)).toBe("");
	expect(textAt(tool, 12)).toBe(report.paragraph(10).text);
	expect(paragraphsIn(tool)).toHaveLength(13);
});

test("press.bullets.backspace", async () => {
	const report = makeDocument(random("press.bullets.backspace"));
	const [north, south, west] = [7, 8, 9].map((number) => report.paragraph(number).text);
	const tool = await openFile(report.file);
	const back = () => tool.run("text.delete", { what: "character-before" });
	const left = () => paragraphAt(tool, 8).indent.left;
	await place(tool, 8);
	await back();
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["•", null, "•"]);
	expectNear(left(), 36, TOLERANCE.length, "the left indent without the bullet");
	await back();
	expect(paragraphAt(tool, 8)).toMatchObject({ style: "Normal", list: null });
	expectNear(left(), 0, TOLERANCE.length, "the left indent at the end");
	expect(textAt(tool, 8)).toBe(south);
	await back();
	expect(textsIn(tool).slice(6, 8)).toEqual([`${north}${south}`, west]);
	expect(labelsOf(tool, 7, 8)).toEqual(["•", "•"]);
	expect(paragraphsIn(tool)).toHaveLength(10);
	// Anywhere else in an item the key only deletes the character before the cursor.
	await placeAtEnd(tool, 8);
	await back();
	expect(textAt(tool, 8)).toBe(west?.slice(0, -1));
	expect(labelsOf(tool, 8)).toEqual(["•"]);
});

/** The width and height of a PNG picture, from its header; throws for other bytes. */
function pngSize(bytes: Uint8Array): [number, number] {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (view.getUint32(0) !== 0x89504e47) throw new Error("The picture is not a PNG");
	return [view.getUint32(16), view.getUint32(20)];
}

/** The picture of the w:numPicBullet the first level of paragraph 1's list names, as VML or a drawing holds it. */
function bulletPicture(docx: Docx): Uint8Array {
	const part = numberingPart(docx);
	const id = find(levelOf(docx, 1).xml, "w:lvlPicBulletId")?.attributes["w:val"];
	const bullet = descendants(docx.xml(part), "w:numPicBullet").find(
		(each) => each.attributes["w:numPicBulletId"] === id,
	);
	const relation =
		descendants(bullet, "v:imagedata")[0]?.attributes["r:id"] ??
		descendants(bullet, "a:blip")[0]?.attributes["r:embed"];
	const path = relation === undefined ? undefined : docx.related(part, relation);
	if (path === undefined) throw new Error("The list's first level has no picture bullet");
	return docx.bytes(path);
}

test("press.bullets.settings", async () => {
	const tool = await openFile(makeLine(random("press.bullets.settings")).file);
	const define = (name: string) => tool.run("list.define-bullet", { files: [fixture(name)] });
	await place(tool, 1);
	await expectSettings(tool, "press.bullets");
	expect(await dialogSettings(tool, "list.define-bullet")).toMatchObject({ alignment: "Left" });
	await define("photo.png");
	expect(labelsOf(tool, 1)).toEqual(["\uFFFC"]);
	expect(pngSize(bulletPicture(await saveDocx(tool)))).toEqual([400, 300]);
	expect(await problemAfter(tool, () => define("notes.txt"))).toBe(
		"Press cannot open notes.txt. It is not a picture or is damaged.",
	);
	expect(labelsOf(tool, 1)).toEqual(["\uFFFC"]);
});
