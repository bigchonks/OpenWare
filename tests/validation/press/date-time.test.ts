import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeLine,
	newDocument,
	openFile,
	openFixture,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	selectText,
	textAt,
	textsIn,
} from "./support.ts";
import { codesOf, DATES, Today } from "./support-references.ts";

test("press.date-time.text", async () => {
	const line = makeLine(random("press.date-time.text"));
	const { text } = line.paragraph(1);
	const today = new Today();
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await tool.run("text.type", { text: " " });
	await tool.run("insert.date-time");
	expect(today.in(DATES["dd/MM/yyyy"]).map((date) => `${text} ${date}`)).toContain(textAt(tool, 1));
	expect(tool.state().fields).toEqual([]);
});

test("press.date-time.field", async () => {
	const values = random("press.date-time.field");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 6));
	const { text } = line.paragraph(1);
	const today = new Today();
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("insert.date-time", { format: 3, update: true });
	const dates = today.in(DATES["d MMMM yyyy"]);
	expect(
		dates.map((date) => `${text.slice(0, chosen.start)}${date}${text.slice(chosen.end)}`),
	).toContain(textAt(tool, 1));
	expect(codesOf(tool)).toEqual(['DATE \\@ "d MMMM yyyy"']);
	const saved = await saveDocx(tool);
	expect(codesOf(saved)).toEqual(['DATE \\@ "d MMMM yyyy"']);
	expect(dates).toContain(saved.fields[0]?.result);
});

test("press.date-time.formats", async () => {
	const today = new Today();
	const tool = await newDocument();
	for (const format of [2, 5, 8, 10]) {
		if (format > 2) await tool.run("text.type", { text: "\n" });
		await tool.run("insert.date-time", { format });
	}
	const texts = textsIn(tool);
	expect(texts).toHaveLength(4);
	for (const [index, format] of (
		["dddd, d MMMM yyyy", "yyyy-MM-dd", "d MMM. yy", "MMM-yy"] as const
	).entries()) {
		expect(today.in(DATES[format]), format).toContain(texts[index]);
	}
});

test("press.date-time.language", async () => {
	const today = new Today();
	const tool = await newDocument();
	await tool.run("insert.date-time", { format: 1, language: "English (United States)" });
	await tool.run("text.type", { text: "\n" });
	await tool.run("insert.date-time", { format: 3, language: "French" });
	const texts = textsIn(tool);
	expect(texts).toHaveLength(2);
	expect(today.in(DATES["M/d/yyyy"])).toContain(texts[0]);
	expect(today.in(DATES["d MMMM yyyy in French"])).toContain(texts[1]?.normalize("NFC"));
	expect(await problemAfter(tool, () => tool.run("insert.date-time", { format: 17 }))).toBe(
		"There are 16 formats.",
	);
	expect(textsIn(tool)).toEqual(texts);
});

test("press.date-time.settings", async () => {
	const tool = await openFixture("fox.docx");
	await selectText(tool, 1, "quick");
	await expectSettings(tool, "press.date-time");
	expect(await dialogSettings(tool, "insert.date-time")).toMatchObject({ update: false });
});
