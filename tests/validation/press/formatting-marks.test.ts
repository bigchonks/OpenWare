import { expect, test } from "vitest";
import {
	type Docx,
	expectFrame,
	makeDocument,
	makeShapes,
	objectNamed,
	openFile,
	paragraphsIn,
	random,
	readDocx,
	saveDocx,
	selectObjects,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";

const MARKS = "view.formatting-marks";

test("press.formatting-marks.toggle", async () => {
	const tool = await openFile(makeDocument(random("press.formatting-marks.toggle")).file);
	expect(tool.state().formattingMarks).toBe(false);
	await tool.run(MARKS);
	expect(tool.state().formattingMarks).toBe(true);
	await tool.run(MARKS);
	expect(tool.state().formattingMarks).toBe(false);
	expect(tool.state().document.unsaved).toBe(false);
	expect(tool.state().undo).toEqual([]);
});

test("press.formatting-marks.hidden-text", async () => {
	const values = random("press.formatting-marks.hidden-text");
	const words: string[] = [];
	for (let i = 0; i < 4; i++) words.push(word(values, words));
	const [first = "", second = "", hidden = "", last = ""] = words;
	const text = [`${first} ${second} `, { text: hidden, hidden: true }, ` ${last}.`];
	const tool = await openFile({ name: "hidden.docx", bytes: writeDocx({ blocks: [{ text }] }) });
	// Each is set twice: a given value is what the marks are then, whatever they were.
	for (const on of [undefined, true, true, false, false]) {
		if (on !== undefined) await tool.run(MARKS, { on });
		const page = tool.state().pages[0]?.text ?? "";
		expect(page).toContain(last);
		expect(page.includes(hidden), `the page holds the hidden word with marks ${on}`).toBe(
			on === true,
		);
		expect(textAt(tool, 1)).toBe(`${first} ${second} ${hidden} ${last}.`);
	}
});

/** What each paragraph of a saved file reads and looks like. */
const looks = (docx: Docx) =>
	paragraphsIn(docx).map(({ text, style, align, indent, spacing, mark }) => {
		const { font, size, bold, italic, colour } = mark;
		return { text, style, align, indent, spacing, font, size, bold, italic, colour };
	});

test("press.formatting-marks.always", async () => {
	const drawing = makeShapes(random("press.formatting-marks.always"));
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	await tool.run(MARKS);
	expect(tool.state().formattingMarks).toBe(true);
	expect(tool.state().selection.objects).toEqual(["Rectangle 1"]);
	const docx = await saveDocx(tool);
	expect(looks(docx)).toEqual(looks(readDocx(drawing.file)));
	for (const { name, left, top, width, height } of drawing.objects) {
		const frame = { left: left ?? null, top: top ?? null, width, height };
		expectFrame(objectNamed(docx, name), frame);
	}
	expect(textsIn(docx, { object: "Text Box 3" })).toEqual([drawing.note]);
});
