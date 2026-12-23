import { expect, test } from "vitest";
import { newDocument, problemAfter, random, textAt, word } from "./support.ts";
import {
	currentName,
	makeRecipients,
	mergeOf,
	openLetter,
	startWithName,
} from "./support-mailings.ts";

test("press.merge-preview.records", async () => {
	const values = random("press.merge-preview.records");
	const list = makeRecipients(values, { count: values.int(3, 6) });
	const { tool, text } = await openLetter(values, list);
	await startWithName(tool, ", ");
	await tool.run("mail.preview");
	expect(textAt(tool, 1)).toBe(`${list.person(1).first}, ${text}`);
	expect(tool.state().disabled).not.toContain("mail.next-record");
	await tool.run("mail.next-record");
	expect(textAt(tool, 1)).toBe(`${list.person(2).first}, ${text}`);
	await tool.run("mail.last-record");
	expect(textAt(tool, 1)).toBe(`${list.people.at(-1)?.first}, ${text}`);
	expect(tool.state().disabled).toContain("mail.next-record");
	await tool.run("mail.preview");
	expect(textAt(tool, 1)).toBe(`«First_Name», ${text}`);
});

test("press.merge-preview.go-to", async () => {
	const values = random("press.merge-preview.go-to");
	const list = makeRecipients(values, { count: values.int(3, 6) });
	const { tool } = await openLetter(values, list);
	const record = values.int(2, list.people.length);
	const missing = list.people.length + 1;
	await tool.run("mail.go-to-record", { record });
	expect(mergeOf(tool).record).toBe(record);
	expect(currentName(tool)).toBe(list.person(record).first);
	expect(await problemAfter(tool, () => tool.run("mail.go-to-record", { record: missing }))).toBe(
		`There is no record ${missing}.`,
	);
	expect(mergeOf(tool).record).toBe(record);
});

test("press.merge-preview.find", async () => {
	const values = random("press.merge-preview.find");
	const list = makeRecipients(values);
	const { tool } = await openLetter(values, list);
	const search = (find: string, field?: string) =>
		tool.run("mail.find-recipient", field === undefined ? { find } : { find, field });
	expect(await search(list.person(3).city.toUpperCase())).toBe(3);
	expect(mergeOf(tool).record).toBe(3);
	expect(await search(list.person(1).first, "First Name")).toBe(1);
	expect(mergeOf(tool).record).toBe(1);
	const { city } = list.person(2);
	expect(await problemAfter(tool, () => search(city, "Last Name"))).toBe(
		`No recipient holds ${city}.`,
	);
	expect(mergeOf(tool).record).toBe(1);
});

test("press.merge-preview.excluded", async () => {
	const values = random("press.merge-preview.excluded");
	const list = makeRecipients(values);
	const { tool, text } = await openLetter(values, list);
	await tool.run("mail.edit-recipients", { include: [1, 3] });
	await startWithName(tool);
	await tool.run("mail.preview", { on: true });
	expect(textAt(tool, 1)).toBe(`${list.person(1).first}${text}`);
	await tool.run("mail.next-record");
	expect(textAt(tool, 1)).toBe(`${list.person(3).first}${text}`);
	expect(mergeOf(tool).record).toBe(2);
	expect(mergeOf(tool).records).toHaveLength(2);
	expect(tool.state().disabled).toContain("mail.next-record");
});

test("press.merge-preview.errors", async () => {
	const values = random("press.merge-preview.errors");
	const tool = await newDocument();
	await tool.run("mail.select-recipients", { files: [makeRecipients(values).file] });
	await startWithName(tool, " ");
	await tool.run("mail.insert-field", { field: "Company" });
	expect(await tool.run("mail.check-errors")).toEqual([]);
	await tool.run("mail.new-list", {
		columns: ["First Name"],
		recipients: [{ "First Name": word(values) }],
	});
	expect(await tool.run("mail.check-errors")).toEqual([
		"The field Company is not in the recipient list.",
	]);
});
