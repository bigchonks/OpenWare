import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	fixture,
	newDocument,
	openFixture,
	place,
	problemAfter,
	random,
	saveDocx,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import {
	linesOf,
	makeRecipients,
	newMainDocument,
	openLetter,
	startMerge,
	startWithName,
} from "./support-mailings.ts";

test("press.merge-fields.insert", async () => {
	const values = random("press.merge-fields.insert");
	const { tool, text } = await openLetter(values, makeRecipients(values));
	await startWithName(tool, ", ");
	const expected = [`«First_Name», ${text}`];
	expect(textsIn(tool)).toEqual(expected);
	const docx = await saveDocx(tool);
	expect(docx.fields.map((field) => field.code.replace(/\s+/g, " "))).toEqual([
		"MERGEFIELD First_Name",
	]);
	const missing = word(values);
	expect(await problemAfter(tool, () => tool.run("mail.insert-field", { field: missing }))).toBe(
		`There is no field named ${missing}.`,
	);
	expect(textsIn(tool)).toEqual(expected);
});

test("press.merge-fields.address-block", async () => {
	const list = makeRecipients(random("press.merge-fields.address-block"));
	const [one, other] = [list.person(1), list.person(2)];
	const tool = await newMainDocument(list);
	await tool.run("mail.address-block");
	expect(textAt(tool, 1)).toBe("«AddressBlock»");
	await tool.run("mail.preview", { on: true });
	expect(linesOf(tool)).toEqual([`${one.first} ${one.last}`, one.company, one.city]);
	await tool.run("mail.next-record");
	expect(linesOf(tool)).toEqual([`${other.first} ${other.last}`, other.city]);
});

test("press.merge-fields.greeting", async () => {
	const list = makeRecipients(random("press.merge-fields.greeting"));
	const { first, last } = list.person(1);
	const tool = await newMainDocument(list);
	await tool.run("mail.greeting-line");
	expect(textAt(tool, 1)).toBe("«GreetingLine»");
	await tool.run("mail.preview", { on: true });
	expect(textAt(tool, 1)).toBe(`Dear ${first} ${last},`);
	await place(tool, 1, 2);
	await tool.run("mail.greeting-line", { greeting: "To", name: "First", punctuation: ":" });
	expect(textsIn(tool)).toEqual([`To ${first}:`]);
	expect((await saveDocx(tool)).fields).toHaveLength(1);
});

test("press.merge-fields.fallback", async () => {
	const tool = await newDocument();
	await tool.run("mail.new-list", {
		columns: ["First Name", "Last Name", "City"],
		recipients: [{ City: word(random("press.merge-fields.fallback")) }],
	});
	await tool.run("mail.greeting-line");
	await tool.run("mail.preview", { on: true });
	expect(textAt(tool, 1)).toBe("Dear Sir or Madam,");
});

test("press.merge-fields.match", async () => {
	const list = makeRecipients(random("press.merge-fields.match"));
	const { first, last, email, city } = list.person(1);
	const tool = await newMainDocument(list);
	await tool.run("mail.address-block");
	await tool.run("mail.preview", { on: true });
	await tool.run("mail.match-fields", { matches: { Company: "(not matched)" } });
	expect(linesOf(tool)).toEqual([`${first} ${last}`, city]);
	await tool.run("mail.match-fields", { matches: { Company: "Email" } });
	expect(linesOf(tool)).toEqual([`${first} ${last}`, email, city]);
});

test("press.merge-fields.settings", async () => {
	const tool = await openFixture("fox.docx");
	await startMerge(tool, { file: fixture("people.csv") });
	await expectSettings(tool, "press.merge-fields");
	expect(await dialogSettings(tool, "mail.greeting-line")).toMatchObject({
		greeting: "Dear",
		name: "First Last",
		punctuation: ",",
	});
});
