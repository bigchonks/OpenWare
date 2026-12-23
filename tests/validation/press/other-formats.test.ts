import { zipEntries } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import { zip } from "../../harness/office/binary.ts";
import type { Random } from "../../harness/seed.ts";
import {
	dialogSettings,
	fixture,
	makeDocument,
	newDocument,
	openFile,
	type Press,
	paragraphAt,
	random,
	stylesIn,
	tableAt,
	tableTexts,
	textsIn,
	unzip,
} from "./support.ts";
import {
	boldIn,
	contentOf,
	htmlInside,
	htmlTexts,
	madeWords,
	stem,
	textFile,
} from "./support-files.ts";

const ODT = "application/vnd.oasis.opendocument.text";

/** Two phrases to take the place of the letters' Dear reader and Good morning, and a name. */
function letterWords(values: Random) {
	const [file = "", one = "", two = "", three = "", four = ""] = madeWords(values, 5);
	const texts = [`${one} ${two.toLowerCase()}`, `${three} ${four.toLowerCase()}`] as const;
	const reworded = (content: string) =>
		content.replace("Dear reader", texts[0]).replace("Good morning", texts[1]);
	return { name: file.toLowerCase(), texts, reworded };
}

/** Opens a letter and expects its two paragraphs: the first centred, the second left-aligned, bold and 14 pt. */
async function expectLetter(file: HeadlessFile, texts: readonly string[]): Promise<void> {
	const tool = await newDocument();
	await tool.open([file]);
	expect(tool.state().document.name).toBe(file.name);
	expect(textsIn(tool)).toEqual(texts);
	expect(paragraphAt(tool, 1).align).toBe("centre");
	const second = paragraphAt(tool, 2);
	expect(second.align).toBe("left");
	for (const run of second.runs) expect(run).toMatchObject({ bold: true, size: 14 });
}

test("press.other-formats.open-rtf", async () => {
	const { name, texts, reworded } = letterWords(random("press.other-formats.open-rtf"));
	await expectLetter(textFile(`${name}.rtf`, reworded(contentOf(fixture("letter.rtf")))), texts);
});

test("press.other-formats.open-odt", async () => {
	const { name, texts, reworded } = letterWords(random("press.other-formats.open-odt"));
	const parts = [...unzip(fixture("letter.odt").bytes)].map(([path, bytes]) => {
		const content = path === "content.xml" ? reworded(contentOf({ name: path, bytes })) : bytes;
		return [path, content] as const;
	});
	await expectLetter({ name: `${name}.odt`, bytes: zip(parts, ["mimetype"]) }, texts);
});

test("press.other-formats.open-html", async () => {
	const values = random("press.other-formats.open-html");
	const [file = "", title = "", first = "", bold = "", last = "", secret = ""] = madeWords(
		values,
		6,
	);
	const page = contentOf(fixture("page.html"))
		.replace("<h1>Plan</h1>", `<h1>${title}</h1>`)
		.replace("Some <b>bold</b> text.", `${first} <b>${bold}</b> ${last}.`)
		.replace("Changed by a script", secret);
	const tool = await newDocument();
	await tool.open([textFile(`${file.toLowerCase()}.html`, page)]);
	expect(textsIn(tool)).toEqual([title, `${first} ${bold} ${last}.`]);
	expect(stylesIn(tool)).toEqual(["Heading 1", "Normal"]);
	expect(boldIn(paragraphAt(tool, 2))).toBe(bold);
	expect((await dialogSettings(tool, "file.properties")).title).not.toBe(secret);
});

/** Opens a file saved from a made report: its paragraphs, first heading, bullets and table are there. */
async function expectReport(
	file: HeadlessFile,
	report: ReturnType<typeof makeDocument>,
): Promise<void> {
	const tool: Press = await openFile(file);
	expect(textsIn(tool), file.name).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(paragraphAt(tool, 2).style, file.name).toBe("Heading 1");
	for (const number of report.list) {
		expect(paragraphAt(tool, number).list?.label, `${file.name}'s bullet`).toMatch(
			/^[^\p{L}\p{N}]$/u,
		);
	}
	expect(paragraphAt(tool, 10).list, file.name).toBeNull();
	expect(tableTexts(tableAt(tool, 1)), file.name).toEqual(report.table);
}

test("press.other-formats.save-rtf-odt", async () => {
	const report = makeDocument(random("press.other-formats.save-rtf-odt"));
	const tool = await openFile(report.file);
	const rtf = await tool.save({ format: "rtf" });
	expect(rtf.name).toBe(`${stem(report.file)}.rtf`);
	expect(contentOf(rtf).startsWith("{\\rtf1")).toBe(true);
	const odt = await tool.save({ format: "odt" });
	expect(odt.name).toBe(`${stem(report.file)}.odt`);
	const type = zipEntries(odt.bytes).find((entry) => entry.name === "mimetype");
	expect(new TextDecoder().decode(type?.bytes)).toBe(ODT);
	await expectReport(rtf, report);
	await expectReport(odt, report);
});

test("press.other-formats.save-html", async () => {
	const report = makeDocument(random("press.other-formats.save-html"));
	const text = (number: number) => report.paragraph(number).text;
	const tool = await openFile(report.file);
	const saved = await tool.save({ format: "html" });
	expect(saved.name).toBe(`${stem(report.file)}.html`);
	const html = contentOf(saved);
	expect(htmlTexts(html, "h1")).toEqual([text(2), text(6)]);
	expect(htmlTexts(html, "h2")).toEqual([text(4)]);
	expect(htmlInside(html, "ul").map((list) => htmlTexts(list, "li"))).toEqual([
		report.list.map(text),
	]);
	const tables = htmlInside(html, "table").map((table) =>
		htmlInside(table, "tr").map((row) => htmlTexts(row, "td|th")),
	);
	expect(tables).toEqual([report.table]);
	expect(html).not.toMatch(/<script/i);
});
