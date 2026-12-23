import { expect, test } from "vitest";
import {
	HARBOR,
	makeDocument,
	makeLine,
	newDocument,
	openFile,
	paragraphsIn,
	problemAfter,
	random,
	readDocx,
	saveDocx,
	stylesIn,
	tableAt,
	tableTexts,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { madeWords, textFile, typeAtStart } from "./support-files.ts";

test("press.templates.report", async () => {
	const tool = await openFile(makeLine(random("press.templates.report")).file);
	await tool.run("file.new-from-gallery", { template: "Report" });
	expect(tool.state().document.name).toBe("Document1");
	const texts = textsIn(tool);
	expect(texts).toHaveLength(12);
	expect(texts.slice(0, 2)).toEqual(["[Report title]", "[Author and date]"]);
	const headings = texts.filter((_, index) => index >= 2 && index % 2 === 0);
	expect(headings).toEqual([
		...["Summary", "Introduction", "Findings"],
		...["Conclusion", "Recommendations"],
	]);
	const sections = headings.flatMap(() => ["Heading 1", "Normal"]);
	expect(stylesIn(tool)).toEqual(["Title", "Subtitle", ...sections]);
});

test("press.templates.invoice", async () => {
	const tool = await newDocument();
	await tool.run("file.new-from-gallery", { template: "Invoice" });
	const table = tableAt(tool, 1);
	expect(table.style).toBe("Grid Table 4 - Accent 1");
	const texts = tableTexts(table);
	expect(texts.map((row) => row.length)).toEqual([4, 4, 4, 4, 4]);
	expect(texts[0]).toEqual(["Description", "Quantity", "Unit price", "Amount"]);
	expect(texts[4]?.[0]).toBe("Total");
	expect(textsIn(tool).at(-1)).toBe("Payment is due within 30 days.");
});

test("press.templates.newsletter", async () => {
	const tool = await newDocument();
	await tool.run("file.new-from-gallery", { template: "Newsletter" });
	expect(tool.state().document.sections).toHaveLength(2);
	const docx = await saveDocx(tool);
	const [first, second] = docx.sections;
	expect(docx.sections).toHaveLength(2);
	expect(first?.columns).toBe(1);
	expect(second).toMatchObject({ columns: 2, type: "continuous" });
	const inSecond = paragraphsIn(docx).slice((second?.first ?? 1) - 1, second?.last);
	const headings = inSecond.filter((paragraph) => paragraph.style === "Heading 1");
	expect(headings.map((heading) => heading.text)).toEqual(Array(3).fill("[Headline]"));
});

test("press.templates.file", async () => {
	const values = random("press.templates.file");
	const [file = "", one = "", other = "", last = "", name = ""] = madeWords(values, 5);
	const blocks = [`${one} ${other.toLowerCase()},`, `${last},`];
	const template = {
		name: `${file.toLowerCase()}.dotx`,
		bytes: writeDocx({ kind: "dotx", theme: HARBOR, blocks }),
	};
	const tool = await newDocument();
	await tool.run("file.new-from-template", { files: [template] });
	expect(textsIn(tool)).toEqual(blocks);
	expect(tool.state().document.theme.name).toBe("Harbor");
	expect(tool.state().document.name).toMatch(/^Document\d+$/);
	const saved = await tool.save({ name: name.toLowerCase() });
	expect(saved.name).toBe(`${name.toLowerCase()}.docx`);
	const docx = readDocx(saved);
	expect(docx.mainType).toMatch(/wordprocessingml\.document\.main\+xml$/);
	expect(textsIn(docx)).toEqual(blocks);
});

test("press.templates.invalid", async () => {
	const values = random("press.templates.invalid");
	const report = makeDocument(values);
	const broken = textFile(
		`${word(values).toLowerCase()}.docx`,
		`${word(values)} is a plain text file, not a document.\n`,
	);
	const tool = await openFile(report.file);
	const problem = await problemAfter(tool, () =>
		tool.run("file.new-from-template", { files: [broken] }),
	);
	expect(problem).toBe(`Press cannot open ${broken.name}. It is not a document or is damaged.`);
	expect(tool.state().document.name).toBe(report.file.name);
	expect(textsIn(tool)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
});

test("press.templates.ask", async () => {
	const values = random("press.templates.ask");
	const line = makeLine(values);
	const typed = word(values);
	const letter = (unsaved: string) =>
		tool.run("file.new-from-gallery", { template: "Letter", unsaved });
	const tool = await openFile(line.file);
	await typeAtStart(tool, 1, `${typed} `);
	await letter("cancel").catch(() => undefined);
	expect(textsIn(tool)).toEqual([`${typed} ${line.paragraph(1).text}`]);
	expect(tool.state().document.name).toBe(line.file.name);
	await letter("discard");
	expect(textsIn(tool)).toHaveLength(9);
	expect(textAt(tool, 1)).toBe("[Your name]");
});
