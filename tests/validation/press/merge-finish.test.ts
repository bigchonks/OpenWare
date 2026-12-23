import { pdfSummary } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	dialogSettings,
	expectSettings,
	fixture,
	openFixture,
	problemAfter,
	random,
	saveDocx,
	setting,
	textAt,
	textsIn,
} from "./support.ts";
import {
	finish,
	joined,
	makeRecipients,
	mergeOf,
	newMainDocument,
	openLetter,
	startMerge,
	startWithName,
} from "./support-mailings.ts";

test("press.merge-finish.letters", async () => {
	const values = random("press.merge-finish.letters");
	const list = makeRecipients(values, { count: values.int(3, 5) });
	const count = list.people.length;
	const { tool, text } = await openLetter(values, list);
	await startWithName(tool, ", ");
	expect(await finish(tool)).toEqual({ name: "Letters1", copies: count });
	const { document, pages, mailMerge } = tool.state();
	expect(document.name).toBe("Letters1");
	expect(document.sections).toHaveLength(count);
	expect(pages.map((page) => page.section)).toEqual(list.people.map((_, index) => index + 1));
	expect(textsIn(tool)).toEqual(list.people.map((person) => `${person.first}, ${text}`));
	expect(mailMerge).toBeNull();
	const docx = await saveDocx(tool);
	expect(docx.sections).toHaveLength(count);
	expect(docx.fields).toEqual([]);
	expect(setting(docx, "w:mailMerge")).toBeUndefined();
});

test("press.merge-finish.range", async () => {
	const list = makeRecipients(random("press.merge-finish.range"));
	const tool = await newMainDocument(list);
	await tool.run("mail.insert-field", { field: "City" });
	expect(await problemAfter(tool, () => finish(tool, { records: "From", from: 2, to: 5 }))).toBe(
		"There is no record 5.",
	);
	expect(mergeOf(tool).type).toBe("Letters");
	expect(textsIn(tool)).toEqual(["«City»"]);
	await finish(tool, { records: "From", from: 2, to: 3 });
	expect(tool.state().pages).toHaveLength(2);
	expect(textsIn(tool)).toEqual([list.person(2).city, list.person(3).city]);
});

test("press.merge-finish.directory", async () => {
	const values = random("press.merge-finish.directory");
	const list = makeRecipients(values, { count: values.int(3, 6) });
	const tool = await newMainDocument(list, "Directory");
	await startWithName(tool, "\t");
	await tool.run("mail.insert-field", { field: "City" });
	expect((await finish(tool)).name).toBe("Directory1");
	const { document, pages } = tool.state();
	expect(document.name).toBe("Directory1");
	expect(document.sections).toHaveLength(1);
	expect(pages).toHaveLength(1);
	expect(textsIn(tool)).toEqual(list.people.map((person) => `${person.first}\t${person.city}`));
});

test("press.merge-finish.empty-lines", async () => {
	const values = random("press.merge-finish.empty-lines");
	const list = makeRecipients(values, { blank: values.int(1, 3) });
	const tool = await newMainDocument(list);
	await startWithName(tool, "\n");
	await tool.run("mail.insert-field", { field: "Company" });
	await tool.run("text.type", { text: "\n" });
	await tool.run("mail.insert-field", { field: "City" });
	expect(textsIn(tool)).toEqual(["«First_Name»", "«Company»", "«City»"]);
	await finish(tool);
	expect(textsIn(tool)).toEqual(
		list.people.flatMap(({ first, company, city }) =>
			company === "" ? [first, city] : [first, company, city],
		),
	);
});

/** Expects a PDF of one page for each first name, holding it and `text` straight after it. */
async function expectLetters(bytes: Uint8Array, names: readonly string[], text: string) {
	const { pages } = await pdfSummary(bytes);
	expect(pages).toHaveLength(names.length);
	names.forEach((name, index) => {
		expect(joined(pages[index]?.text ?? ""), `page ${index + 1}`).toContain(joined(name + text));
	});
}

test("press.merge-finish.pdf", async () => {
	const values = random("press.merge-finish.pdf");
	const list = makeRecipients(values, { count: values.int(3, 5) });
	const { tool, text, stem } = await openLetter(values, list);
	await startWithName(tool);
	const file = await tool.save({ format: "pdf", merge: { records: "All" } });
	expect(file.name).toBe(`${stem}.pdf`);
	await expectLetters(
		file.bytes,
		list.people.map((person) => person.first),
		text,
	);
	expect(tool.state().document.name).toBe(`${stem}.docx`);
	expect(mergeOf(tool).type).toBe("Letters");
	expect(textAt(tool, 1)).toBe(`«First_Name»${text}`);
});

test("press.merge-finish.printer", async () => {
	const values = random("press.merge-finish.printer");
	const list = makeRecipients(values);
	const { tool, text, stem } = await openLetter(values, list);
	await startWithName(tool);
	const print = (to: number) => tool.run("mail.print-documents", { records: "From", from: 2, to });
	const expectOpen = () => {
		expect(tool.state().document.name).toBe(`${stem}.docx`);
		expect(mergeOf(tool).type).toBe("Letters");
		expect(textAt(tool, 1)).toBe(`«First_Name»${text}`);
	};
	const printed = (await print(3)) as HeadlessFile & { readonly pages: number };
	expect(printed.name).toBe(`${stem}.pdf`);
	expect(printed.pages).toBe(2);
	await expectLetters(printed.bytes, [list.person(2).first, list.person(3).first], text);
	expectOpen();
	expect(await problemAfter(tool, () => print(5))).toBe("There is no record 5.");
	expectOpen();
});

test("press.merge-finish.settings", async () => {
	const tool = await openFixture("fox.docx");
	await startMerge(tool, { file: fixture("people.csv") });
	await expectSettings(tool, "press.merge-finish");
	expect(await dialogSettings(tool, "mail.finish-document")).toMatchObject({ records: "All" });
});
