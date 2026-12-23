import { expect, test } from "vitest";
import {
	makeDocument,
	newDocument,
	openFile,
	type Press,
	paragraphAt,
	paragraphsIn,
	random,
	saveDocx,
	stylesIn,
	tableCount,
	textsIn,
	word,
} from "./support.ts";
import { boldIn, contentOf, madeWords, stem, textFile, typeAtStart } from "./support-files.ts";

/** A Markdown file like notes.md with other words, and the words. */
function makeNotes(label: string) {
	const values = random(label);
	const [file = "", title = "", ...rest] = madeWords(values, 7);
	const [first = "", bold = "", last = "", one = "", two = ""] = rest;
	const words = { title, first, bold: bold.toLowerCase(), last: last.toLowerCase(), one, two };
	const content = `# ${title}\n\n${first} **${words.bold}** ${words.last}.\n\n- ${one}\n- ${two}\n`;
	const texts = [title, `${first} ${words.bold} ${words.last}.`, one, two];
	return { values, words, texts, file: textFile(`${file.toLowerCase()}.md`, content) };
}

/** Expects paragraphs 3 and 4 to be bullets of one list. */
async function expectOneBulletedList(tool: Press): Promise<void> {
	for (const number of [3, 4]) {
		const { list } = paragraphAt(tool, number);
		expect(list?.level).toBe(1);
		expect(list?.label, "a bullet").toMatch(/^[^\p{L}\p{N}]$/u);
	}
	const docx = await saveDocx(tool, { format: "docx" });
	const [one, two] = [3, 4].map((number) => paragraphAt(docx, number).list?.numId);
	expect(one).toBe(two);
}

test("press.text-files.open-txt", async () => {
	const values = random("press.text-files.open-txt");
	const [name = "", ...rest] = madeWords(values, 5);
	const [one = "", two = "", three = "", four = ""] = rest;
	const lines = [`${one} ${two.toLowerCase()}`, `${three} ${four.toLowerCase()}`];
	const file = textFile(`${name.toLowerCase()}.txt`, lines.join("\n"));
	const tool = await newDocument();
	const normal = paragraphAt(tool, 1);
	await tool.open([file]);
	expect(tool.state().document.name).toBe(file.name);
	expect(textsIn(tool)).toEqual(lines);
	for (const { style, align, indent, list, runs } of paragraphsIn(tool)) {
		expect({ style, align, indent, list }).toEqual({
			style: "Normal",
			align: "left",
			indent: { left: 0, right: 0, firstLine: 0 },
			list: null,
		});
		for (const run of runs) expect(run).toMatchObject({ ...normal.mark, style: null });
	}
	const saved = await tool.save();
	expect(saved.name).toBe(file.name);
	expect(
		contentOf(saved)
			.replace(/\r?\n$/, "")
			.split(/\r?\n/),
	).toEqual(lines);
});

test("press.text-files.save-txt", async () => {
	const report = makeDocument(random("press.text-files.save-txt"));
	const tool = await openFile(report.file);
	const saved = await tool.save({ format: "txt" });
	expect(saved.name).toBe(`${stem(report.file)}.txt`);
	const lines = report.paragraphs.map(({ number, text }) =>
		report.list.includes(number) ? `•\t${text}` : text,
	);
	lines.splice(10, 0, ...report.table.map((row) => row.join("\t")));
	expect(contentOf(saved)).toBe(lines.map((line) => `${line}\r\n`).join(""));
});

test("press.text-files.open-md", async () => {
	const { file, texts, words } = makeNotes("press.text-files.open-md");
	const tool = await newDocument();
	await tool.open([file]);
	expect(textsIn(tool)).toEqual(texts);
	expect(stylesIn(tool).slice(0, 2)).toEqual(["Heading 1", "Normal"]);
	expect(boldIn(paragraphAt(tool, 2))).toBe(words.bold);
	await expectOneBulletedList(tool);
});

test("press.text-files.save-md", async () => {
	const report = makeDocument(random("press.text-files.save-md"));
	const text = (number: number) => report.paragraph(number).text;
	const row = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;
	const tool = await openFile(report.file);
	const saved = await tool.save({ format: "md" });
	expect(saved.name).toBe(`${stem(report.file)}.md`);
	const lines = contentOf(saved).split("\n");
	expect(lines.slice(0, 3)).toEqual([`# ${text(1)}`, "", `# ${text(2)}`]);
	const [header = [], second = []] = report.table;
	const expected = [
		`## ${text(4)}`,
		...report.list.map((number) => `- ${text(number)}`),
		...[row(header), "| --- | --- | --- |", row(second)],
	];
	for (const line of expected) expect(lines).toContain(line);
});

test("press.text-files.round-trip", async () => {
	const { values, file, texts, words } = makeNotes("press.text-files.round-trip");
	const typed = word(values, texts);
	const tool = await openFile(file);
	await typeAtStart(tool, 2, `${typed} `);
	const saved = await tool.save();
	expect(saved.name).toBe(file.name);
	const blocks = [
		`# ${words.title}`,
		`${typed} ${words.first} **${words.bold}** ${words.last}.`,
		`- ${words.one}`,
	].join("\n\n");
	const content = contentOf(saved).trimEnd();
	expect(content.startsWith(`${blocks}\n`), content).toBe(true);
	expect(content.slice(blocks.length).trim()).toBe(`- ${words.two}`);
	const again = await openFile(saved);
	const [title = "", second = "", ...items] = texts;
	expect(textsIn(again)).toEqual([title, `${typed} ${second}`, ...items]);
	expect(tableCount(again)).toBe(0);
});
