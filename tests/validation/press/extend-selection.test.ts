import { expect, test } from "vitest";
import {
	expectCursor,
	expectSelected,
	makeDocument,
	makeLine,
	makeShapes,
	openFile,
	place,
	random,
	selectText,
	textsIn,
	writeDocx,
} from "./support.ts";
import { madeWords, typeAtStart } from "./support-files.ts";

test("press.extend-selection.extend", async () => {
	const values = random("press.extend-selection.extend");
	const report = makeDocument(values);
	const chosen = report.word(3, values.int(2, 8));
	const at = values.int(chosen.start + 1, chosen.end - 1);
	const sentence = { paragraph: 3, start: 0, end: report.paragraph(3).text.length };
	const paragraph = { paragraph: 3, start: 0, to: 4, end: 0 };
	const whole = { paragraph: 1, start: 0, to: 11, end: report.paragraph(11).text.length };
	const tool = await openFile(report.file);
	await place(tool, 3, at);
	await tool.run("select.extend");
	expectCursor(tool, 3, at);
	const presses = [
		{ paragraph: 3, start: chosen.start, end: chosen.end + 1 },
		sentence,
		paragraph,
		whole,
	];
	for (const range of presses) {
		await tool.run("select.extend");
		expectSelected(tool, range);
	}
	for (const range of [paragraph, sentence]) {
		await tool.run("select.shrink");
		expectSelected(tool, range);
	}
});

test("press.extend-selection.to", async () => {
	const values = random("press.extend-selection.to");
	const line = makeLine(values);
	const { text, words } = line.paragraph(1);
	const from = values.int(2, 3);
	const { start } = line.word(1, from);
	const later = line.word(1, from + values.int(1, 2));
	// A character of a later word, unlike the one at the cursor, so its next place leaves no doubt.
	const letters = [...later.text].filter((letter) => letter !== text[start]);
	const letter = values.pick(letters);
	const end = text.indexOf(letter, start) + 1;
	const next = words.find((each) => each.start > end)?.start ?? text.length;
	const tool = await openFile(line.file);
	await place(tool, 1, start);
	await tool.run("select.extend");
	await tool.run("select.extend", { to: letter });
	expectSelected(tool, { paragraph: 1, start, end });
	expect(textsIn(tool)).toEqual([text]);
	await tool.run("text.move", { to: "word-right" });
	expectSelected(tool, { paragraph: 1, start, end: next });
	await tool.run("select.none");
	expectSelected(tool, { paragraph: 1, start, end: next });
	// With Extend Selection off, Right collapses the selection to its end.
	await tool.run("text.move", { to: "character-right" });
	expectCursor(tool, 1, next);
});

test("press.extend-selection.column", async () => {
	const values = random("press.extend-selection.column");
	const [file = "", shared = "", one = "", two = ""] = madeWords(values, 4);
	const blocks = [`${shared} ${one.toLowerCase()}`, `${shared} ${two.toLowerCase()}`];
	const end = shared.length;
	const tool = await openFile({
		name: `${file.toLowerCase()}.docx`,
		bytes: writeDocx({ blocks }),
	});
	await place(tool, 1);
	await tool.run("select.column");
	await place(tool, 2, end);
	expectSelected(tool, { paragraph: 1, start: 0, end }, { paragraph: 2, start: 0, end });
	await tool.run("text.delete");
	expect(textsIn(tool)).toEqual([` ${one.toLowerCase()}`, ` ${two.toLowerCase()}`]);
});

test("press.extend-selection.similar", async () => {
	const values = random("press.extend-selection.similar");
	const report = makeDocument(values);
	const length = (number: number) => report.paragraph(number).text.length;
	const tool = await openFile(report.file);
	await place(tool, 2, values.int(1, 5));
	await tool.run("select.similar");
	// The stretch may take the paragraph's mark, which the criterion leaves open.
	const found = tool.state().selection.ranges.map(({ paragraph, start, to, end }) => ({
		paragraph,
		start,
		end: to === paragraph + 1 && end === 0 ? length(paragraph) : end,
	}));
	expect(found).toEqual(
		[2, 6].map((paragraph) => ({ paragraph, start: 0, end: length(paragraph) })),
	);
	const first = report.word(3, values.int(1, 9));
	const other = report.word(10, values.int(1, 6));
	await selectText(tool, 3, first.text);
	await tool.run("select.add", { paragraph: 10, start: other.start, end: other.end });
	expectSelected(
		tool,
		{ paragraph: 3, start: first.start, end: first.end },
		{ paragraph: 10, start: other.start, end: other.end },
	);
});

test("press.extend-selection.objects", async () => {
	const drawing = makeShapes(random("press.extend-selection.objects"));
	const frames = drawing.objects.map(({ left = 0, top = 0, width, height }) => ({
		...{ left, top, width, height },
		bottom: top + height,
	}));
	const [first, second] = frames;
	if (first === undefined || second === undefined) throw new Error("There are three objects");
	const [left, top] = [first.left - 10, Math.min(first.top, second.top) - 10];
	// Past the middle of Oval 2, so only Rectangle 1 lies wholly inside.
	const area = {
		...{ page: 1, left, top },
		width: second.left + second.width / 2 - left,
		height: Math.max(first.bottom, second.bottom) + 5 - top,
	};
	const tool = await openFile(drawing.file);
	await tool.run("select.objects", { on: true });
	await tool.run("select.area", area);
	expect(tool.state().selection.objects).toEqual(["Rectangle 1"]);
	const presses = [
		["select.next-object", "Oval 2"],
		["select.next-object", "Text Box 3"],
		["select.previous-object", "Oval 2"],
	] as const;
	for (const [command, name] of presses) {
		await tool.run(command);
		expect(tool.state().selection.objects).toEqual([name]);
	}
});

test("press.extend-selection.go-back", async () => {
	const values = random("press.extend-selection.go-back");
	const report = makeDocument(values);
	const [typed = ""] = madeWords(values, 1);
	const edited = values.shuffle([3, 5, 10, 11]).slice(0, 3);
	const tool = await openFile(report.file);
	for (const paragraph of edited) await typeAtStart(tool, paragraph, `${typed} `);
	await place(tool, 1);
	for (const paragraph of edited.toReversed()) {
		await tool.run("select.go-back");
		expectCursor(tool, paragraph, typed.length + 1);
	}
	await tool.run("select.go-back");
	expectCursor(tool, 1, 0);
});
