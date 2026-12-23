import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	fixture,
	openFixture,
	place,
	placeAtEnd,
	random,
	saveDocx,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import {
	finish,
	makeRecipients,
	newMainDocument,
	startMerge,
	startWithName,
} from "./support-mailings.ts";

test("press.merge-rules.if", async () => {
	const values = random("press.merge-rules.if");
	const list = makeRecipients(values);
	const insert = word(values);
	const otherwise = word(values, [insert]);
	const tool = await newMainDocument(list);
	await tool.run("mail.preview", { on: true });
	await tool.run("mail.rule-if", {
		field: "City",
		comparison: "Equal to",
		compareTo: list.person(2).city,
		insert,
		otherwise,
	});
	expect(textAt(tool, 1)).toBe(otherwise);
	await tool.run("mail.next-record");
	expect(textAt(tool, 1)).toBe(insert);
	const codes = (await saveDocx(tool)).fields.map((field) => field.code);
	expect(codes[0]).toMatch(/^IF\b/i);
	expect(codes.join("\n")).toMatch(/MERGEFIELD\s+"?City\b/i);
});

test("press.merge-rules.skip", async () => {
	const values = random("press.merge-rules.skip");
	const list = makeRecipients(values, { count: values.int(3, 5), blank: values.int(1, 3) });
	const tool = await newMainDocument(list);
	await startWithName(tool);
	await place(tool, 1);
	await tool.run("mail.rule-skip-record-if", { field: "Company", comparison: "Is blank" });
	await placeAtEnd(tool, 1);
	await tool.run("mail.rule-record-number");
	await tool.run("text.type", { text: " " });
	await tool.run("mail.rule-sequence-number");
	await finish(tool);
	const merged = list.people
		.map(({ first, company }, index) => ({ first, company, record: index + 1 }))
		.filter(({ company }) => company !== "");
	expect(textsIn(tool)).toEqual(
		merged.map(({ first, record }, index) => `${first}${record} ${index + 1}`),
	);
});

test("press.merge-rules.next", async () => {
	const list = makeRecipients(random("press.merge-rules.next"));
	const [one, two, three] = list.people.map((person) => person.first);
	const tool = await newMainDocument(list);
	await startWithName(tool, " ");
	await tool.run("mail.rule-next-record");
	await tool.run("mail.insert-field", { field: "First Name" });
	await finish(tool);
	expect(tool.state().document.sections).toHaveLength(2);
	expect(textsIn(tool)).toEqual([`${one} ${two}`, `${three} `]);
});

test("press.merge-rules.fill-in", async () => {
	const values = random("press.merge-rules.fill-in");
	const list = makeRecipients(values);
	const prompt = `Which ${word(values).toLowerCase()}?`;
	const defaultText = word(values);
	const answer = word(values, [defaultText]);
	const tool = await newMainDocument(list);
	await tool.run("mail.rule-fill-in", { prompt, defaultText, once: true });
	expect(textsIn(tool)).toEqual([defaultText]);
	const { name } = tool.state().document;
	await expect(finish(tool)).rejects.toThrow(prompt);
	expect(tool.state().document.name).toBe(name);
	expect(textsIn(tool)).toEqual([defaultText]);
	await finish(tool, { answers: [answer] });
	expect(textsIn(tool)).toEqual([answer, answer, answer]);
});

test("press.merge-rules.bookmark", async () => {
	const values = random("press.merge-rules.bookmark");
	const bookmark = word(values);
	const value = word(values, [bookmark]);
	const tool = await newMainDocument(makeRecipients(values));
	await tool.run("mail.rule-set-bookmark", { bookmark, value });
	expect(textsIn(tool)).toEqual([""]);
	await tool.run("insert.field", { code: `REF ${bookmark}` });
	expect(textsIn(tool)).toEqual([value]);
	expect(await tool.run("bookmark.list")).toEqual([bookmark]);
});

test("press.merge-rules.settings", async () => {
	const tool = await openFixture("fox.docx");
	await startMerge(tool, { file: fixture("people.csv") });
	await expectSettings(tool, "press.merge-rules");
	expect(await dialogSettings(tool, "mail.rule-if")).toMatchObject({ comparison: "Equal to" });
	expect(await dialogSettings(tool, "mail.rule-ask")).toMatchObject({ once: false });
});
