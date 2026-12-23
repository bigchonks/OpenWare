import { expect, test } from "vitest";
import {
	expectFrame,
	expectSelected,
	objectNamed,
	paragraphAt,
	place,
	placeAtEnd,
	png,
	select,
	stylesIn,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import {
	inserted,
	openLine,
	openReport,
	runDisabled,
	selectWord,
	sentence,
	without,
} from "./support-text.ts";

test("press.clipboard.cut-paste", async () => {
	const { values, line, words, tool } = await openLine("press.clipboard.cut-paste");
	const position = values.int(2, 4);
	const chosen = line.word(1, position);
	const left = without(words, position - 1);
	const after = values.int(position, 5);
	await selectWord(tool, chosen);
	await tool.run("edit.cut");
	expect(textAt(tool, 1)).toBe(sentence(left));
	await place(tool, 1, left.slice(0, after).join(" ").length);
	await tool.run("edit.paste");
	expect(textAt(tool, 1)).toBe(sentence(inserted(left, after, chosen.text)));
});

test("press.clipboard.exact", async () => {
	const { values, line, text, tool } = await openLine("press.clipboard.exact");
	const chosen = line.word(1, values.int(2, 3));
	const target = line.word(1, values.int(4, 6));
	const start = chosen.start + values.int(2, 4);
	const part = text.slice(start, chosen.end);
	const cut = text.slice(0, start) + text.slice(chosen.end);
	const at = target.end - part.length;
	await select(tool, { paragraph: 1, start, end: chosen.end });
	await tool.run("edit.cut");
	expect(textAt(tool, 1)).toBe(cut);
	await place(tool, 1, at);
	await tool.run("edit.paste");
	expect(textAt(tool, 1)).toBe(cut.slice(0, at) + part + cut.slice(at));
});

test("press.clipboard.paragraphs", async () => {
	const { report, tool } = await openReport("press.clipboard.paragraphs");
	const texts = report.paragraphs.map((paragraph) => paragraph.text);
	const styles = report.paragraphs.map((paragraph) => paragraph.style);
	await select(tool, { paragraph: 6, start: 0, to: 8, end: 0 });
	await tool.run("edit.copy");
	await place(tool, 11);
	await tool.run("edit.paste");
	expect(textsIn(tool)).toEqual([...texts.slice(0, 10), texts[5], texts[6], texts[10]]);
	expect(stylesIn(tool)).toEqual([...styles.slice(0, 10), styles[5], styles[6], styles[10]]);
	for (const number of [7, 12]) {
		expect(paragraphAt(tool, number).list).toMatchObject({ label: "•", level: 1 });
	}
	expect([6, 11, 13].map((number) => paragraphAt(tool, number).list)).toEqual([null, null, null]);
});

test("press.clipboard.drag", async () => {
	const { values, line, text, words, tool } = await openLine("press.clipboard.drag");
	const position = values.int(4, 6);
	const dragged = line.word(1, position);
	const before = values.int(2, position - 2);
	const target = line.word(1, before).start;
	await selectWord(tool, dragged);
	await tool.run("text.drag", { paragraph: 1, offset: target });
	expect(textAt(tool, 1)).toBe(
		sentence(inserted(without(words, position - 1), before - 1, dragged.text)),
	);
	expectSelected(tool, { paragraph: 1, start: target, end: target + dragged.text.length });
	await tool.run("edit.undo");
	expect(textAt(tool, 1)).toBe(text);
	await selectWord(tool, dragged);
	await tool.run("text.drag", { paragraph: 1, offset: target, copy: true });
	expect(textAt(tool, 1)).toBe(sentence(inserted(words, before - 1, dragged.text)));
});

test("press.clipboard.markdown", async () => {
	const { values, report, tool } = await openReport("press.clipboard.markdown");
	const bold = report.word(3, values.int(2, 8));
	const { text } = report.paragraph(3);
	await selectWord(tool, bold, 3);
	await tool.run("text.bold");
	const { body } = tool.state();
	await select(tool, { paragraph: 2, start: 0, to: 3, end: text.length });
	const first = (await tool.run("edit.copy-markdown")) as string;
	const marked = `${text.slice(0, bold.start)}**${bold.text}**${text.slice(bold.end)}`;
	expect(first.trimEnd()).toBe(`# ${report.paragraph(2).text}\n\n${marked}`);
	await select(tool, { paragraph: 7, start: 0, to: 9, end: report.paragraph(9).text.length });
	const second = (await tool.run("edit.copy-markdown")) as string;
	expect(second.trimEnd()).toBe(
		report.list.map((number) => `- ${report.paragraph(number).text}`).join("\n"),
	);
	expect(tool.state().body).toEqual(body);
});

test("press.clipboard.other-app", async () => {
	const { values, text, tool } = await openLine("press.clipboard.other-app");
	const [width, height] = [values.int(100, 500), values.int(100, 400)];
	const photo = {
		name: `${word(values).toLowerCase()}.png`,
		bytes: png(width, height, (x) => (x < width / 2 ? "#FF0000" : "#0000FF")),
	};
	const bye = word(values);
	const commands = ["edit.cut", "edit.copy", "edit.copy-markdown"];
	await place(tool, 1);
	expect(tool.state().disabled).toEqual(expect.arrayContaining(commands));
	for (const command of commands) await runDisabled(tool, command);
	expect(textsIn(tool)).toEqual([text]);
	await tool.run("edit.paste", { files: [photo] });
	const picture = objectNamed(tool, "Picture 1");
	expect(picture).toMatchObject({ kind: "picture", wrapping: "in-line" });
	expect(picture.anchor).toEqual({ in: null, paragraph: 1, offset: 0 });
	expectFrame(picture, { width: width * 0.75, height: height * 0.75 });
	expect(textAt(tool, 1)).toBe(`\uFFFC${text}`);
	await placeAtEnd(tool, 1);
	await tool.run("edit.paste", { text: bye });
	expect(textAt(tool, 1)).toBe(`\uFFFC${text}${bye}`);
});
