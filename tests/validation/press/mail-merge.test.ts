import { expect, test } from "vitest";
import {
	find,
	fixture,
	makeLine,
	openFile,
	problemAfter,
	random,
	readDocx,
	saveDocx,
	setting,
	tableAt,
	tableCount,
	tableTexts,
	textsIn,
} from "./support.ts";
import { FIELDS, makeRecipients, mergeOf, openLetter } from "./support-mailings.ts";

test("press.mail-merge.start", async () => {
	const line = makeLine(random("press.mail-merge.start"));
	const text = [line.paragraph(1).text];
	const tool = await openFile(line.file);
	await tool.run("mail.start", { type: "Letters" });
	const main = await saveDocx(tool);
	expect(textsIn(main)).toEqual(text);
	const type = find(setting(main, "w:mailMerge"), "w:mainDocumentType");
	expect(type?.attributes["w:val"]).toBe("formLetters");
	await tool.run("mail.start", { type: "Normal Document" });
	const normal = await saveDocx(tool);
	expect(textsIn(normal)).toEqual(text);
	expect(setting(normal, "w:mailMerge")).toBeUndefined();
});

test("press.mail-merge.recipients", async () => {
	const values = random("press.mail-merge.recipients");
	const list = makeRecipients(values, { count: values.int(3, 6) });
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await tool.run("mail.start", { type: "Letters" });
	const read = await tool.run("mail.select-recipients", { files: [list.file] });
	expect(read).toEqual({ fields: [...FIELDS], recipients: list.people.length });
	const { source, fields, recipients } = mergeOf(tool);
	expect(source).toBe(list.file.name);
	expect(fields).toEqual([...FIELDS]);
	expect(recipients).toEqual(
		list.values.map((data, index) => ({ number: index + 1, included: true, values: data })),
	);
});

test("press.mail-merge.invalid", async () => {
	const values = random("press.mail-merge.invalid");
	const list = makeRecipients(values);
	const { tool } = await openLetter(values, list);
	const photo = fixture("photo.png");
	expect(
		await problemAfter(tool, () => tool.run("mail.select-recipients", { files: [photo] })),
	).toBe("photo.png holds no list of recipients.");
	const { source, recipients } = mergeOf(tool);
	expect(source).toBe(list.file.name);
	expect(recipients.map((recipient) => recipient.values)).toEqual(list.values);
});

test("press.mail-merge.saved", async () => {
	const values = random("press.mail-merge.saved");
	const list = makeRecipients(values);
	const { tool } = await openLetter(values, list);
	const file = await tool.save();
	const docx = readDocx(file);
	const parts = docx.relationships(docx.main).filter((each) => each.type.endsWith("/customXml"));
	expect(parts.length, "custom XML parts of the document").toBeGreaterThan(0);
	const again = await openFile(file);
	const { type, fields, recipients } = mergeOf(again);
	expect(type).toBe("Letters");
	expect(fields).toEqual([...FIELDS]);
	expect(recipients.map((recipient) => recipient.values)).toEqual(list.values);
});

test("press.mail-merge.replace", async () => {
	const line = makeLine(random("press.mail-merge.replace"));
	const tool = await openFile(line.file);
	const labels = { type: "Labels", product: "L7160" };
	await expect(tool.run("mail.start", labels)).rejects.toThrow(
		"This replaces the contents of the document. Do you want to continue?",
	);
	expect(textsIn(tool)).toEqual([line.paragraph(1).text]);
	expect(tableCount(tool)).toBe(0);
	expect(tool.state().mailMerge).toBeNull();
	await tool.run("mail.start", { ...labels, confirm: true });
	expect(tableCount(tool)).toBe(1);
	const sheet = tableTexts(tableAt(tool, 1));
	expect(sheet).toHaveLength(7);
	const left = [...textsIn(tool), ...sheet.flat()].join("\n");
	for (const { text } of line.paragraph(1).words) expect(left).not.toContain(text);
});

test("press.mail-merge.pane", async () => {
	const values = random("press.mail-merge.pane");
	const list = makeRecipients(values);
	const tool = await openFile(makeLine(values).file);
	await tool.run("mail.pane", { on: true });
	expect(tool.state().taskPane).toBe("Mail Merge");
	expect(mergeOf(tool).step).toBe(1);
	await tool.run("mail.start", { type: "Letters" });
	expect(await problemAfter(tool, () => tool.run("mail.pane", { step: 5 }))).toBe(
		"Select recipients first.",
	);
	expect(mergeOf(tool).step).not.toBe(5);
	await tool.run("mail.select-recipients", { files: [list.file] });
	await tool.run("mail.pane", { step: 5 });
	expect(tool.state().taskPane).toBe("Mail Merge");
	expect(mergeOf(tool).step).toBe(5);
});
