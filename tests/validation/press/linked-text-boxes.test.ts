import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	find,
	newDocument,
	objectNamed,
	openFile,
	problemAfter,
	random,
	readDocx,
	selectObjects,
	textsIn,
} from "./support.ts";
import {
	draw,
	drawFrame,
	expectDisabled,
	OVAL,
	openDrawing,
	RECTANGLE,
	TEXT_BOX,
	textInside,
	words,
} from "./support-shapes.ts";

const [FIRST, SECOND] = ["Text Box 1", "Text Box 2"];

/** A new document with Text Box 1, high enough for a line or two of the six paragraphs' text, and an empty Text Box 2 with room for the rest; Text Box 1 selected. */
async function withBoxes(values: Random, texts: readonly string[]) {
	const tool = await newDocument();
	const top = values.int(120, 250);
	const small = { left: values.int(80, 140), top, width: 100, height: values.int(36, 44) };
	const large = { left: values.int(280, 340), top, width: 100, height: values.int(260, 340) };
	expect(await drawFrame(tool, "Text Box", small)).toBe(FIRST);
	await tool.run("text.type", { text: texts.join("\n") });
	expect(await drawFrame(tool, "Text Box", large)).toBe(SECOND);
	await selectObjects(tool, FIRST);
	return tool;
}

test("press.linked-text-boxes.flow", async () => {
	const values = random("press.linked-text-boxes.flow");
	const texts = words(values, 6);
	const tool = await withBoxes(values, texts);
	await tool.run("shape.create-link", { to: SECOND });
	expect(textsIn(tool, { object: FIRST })).toEqual(texts);
	const [first = [], second = []] = [FIRST, SECOND].map((name) =>
		objectNamed(tool, name).shownText.split("\n"),
	);
	expect(first[0]).toBe(texts[0]);
	expect(first).not.toContain(texts[5]);
	expect([...first, ...second]).toEqual(texts);
});

test("press.linked-text-boxes.saved", async () => {
	const values = random("press.linked-text-boxes.saved");
	const [text = ""] = words(values, 1);
	const tool = await withBoxes(values, [text]);
	await tool.run("shape.create-link", { to: SECOND });
	const file = await tool.save();
	const docx = readDocx(file);
	const story = find(objectNamed(docx, FIRST).graphic, "wps:txbx");
	expect(story?.attributes.id, "the id of the wps:txbx").toBeDefined();
	expect(textsIn(docx, { object: FIRST })).toEqual([text]);
	const linked = find(objectNamed(docx, SECOND).graphic, "wps:linkedTxbx");
	expect(linked?.attributes).toMatchObject({ id: story?.attributes.id, seq: "1" });
	const opened = await openFile(file);
	expect(objectNamed(opened, FIRST).linksTo).toBe(SECOND);
	expect(textsIn(opened, { object: FIRST })).toEqual([text]);
});

test("press.linked-text-boxes.break", async () => {
	const values = random("press.linked-text-boxes.break");
	const texts = words(values, 6);
	const tool = await withBoxes(values, texts);
	await tool.run("shape.create-link", { to: SECOND });
	await selectObjects(tool, FIRST);
	await tool.run("shape.break-link");
	expect(textsIn(tool, { object: FIRST })).toEqual(texts);
	expect(objectNamed(tool, SECOND).shownText).toBe("");
	expect(textInside(tool, SECOND)).toBe("");
	expect(objectNamed(tool, FIRST).linksTo).toBeNull();
	expect(tool.state().disabled).not.toContain("shape.create-link");
});

test("press.linked-text-boxes.problems", async () => {
	const values = random("press.linked-text-boxes.problems");
	const [x, y] = [values.int(80, 150), values.int(610, 740)];
	const { tool, note } = await openDrawing(values);
	const line = await draw(tool, "Line", [x, y], [x + values.int(100, 200), y]);
	expect(line).toBe("Straight Connector 4");
	const empty = await draw(tool, "Text Box", [values.int(380, 500), y]);
	await selectObjects(tool, empty);
	for (const [to, problem] of [
		[TEXT_BOX, `${TEXT_BOX} is not empty.`],
		[line, `${line} is not a text box.`],
	]) {
		expect(await problemAfter(tool, () => tool.run("shape.create-link", { to }))).toBe(problem);
		expect(objectNamed(tool, empty).linksTo).toBeNull();
	}
	expect(textInside(tool, TEXT_BOX)).toBe(note);
	await selectObjects(tool, RECTANGLE, OVAL);
	expectDisabled(tool, "shape.create-link", "shape.break-link");
});
