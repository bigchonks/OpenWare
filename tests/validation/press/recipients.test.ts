import { expect, test } from "vitest";
import { newDocument, problemAfter, random, word } from "./support.ts";
import { makeRecipients, mergeOf, openLetter, recordNames } from "./support-mailings.ts";

test("press.recipients.new-list", async () => {
	const values = random("press.recipients.new-list");
	const [one, other] = [1, 2].map(() => ({ Name: word(values), Town: word(values) }));
	const columns = ["Name", "Town"];
	const tool = await newDocument();
	await tool.run("mail.new-list", { columns, recipients: [one, other] });
	const made = mergeOf(tool);
	expect(made.type).toBe("Letters");
	expect(made.fields).toEqual(columns);
	expect(made.recipients.map((recipient) => recipient.values)).toEqual([one, other]);
	expect(
		await problemAfter(tool, () => tool.run("mail.new-list", { columns, recipients: [] })),
	).toBe("A list needs at least one recipient.");
	expect(mergeOf(tool)).toEqual(made);
});

test("press.recipients.include-sort", async () => {
	const values = random("press.recipients.include-sort");
	const list = makeRecipients(values, { count: values.int(3, 6) });
	const { tool } = await openLetter(values, list);
	await tool.run("mail.edit-recipients", { sort: [{ field: "City", order: "ascending" }] });
	const sorted = [...list.people].sort((a, b) => (a.city < b.city ? -1 : 1));
	expect(recordNames(tool)).toEqual(sorted.map((person) => person.first));
	const cleared = values.pick(list.people);
	const include = list.people.flatMap((person, index) => (person === cleared ? [] : [index + 1]));
	await tool.run("mail.edit-recipients", { include });
	expect(recordNames(tool)).toEqual(
		sorted.filter((person) => person !== cleared).map((person) => person.first),
	);
	const { recipients } = mergeOf(tool);
	expect(recipients.map(({ number, values: data }) => [number, data["First Name"]])).toEqual(
		list.people.map((person, index) => [index + 1, person.first]),
	);
	expect(recipients.filter((each) => each.included).map((each) => each.number)).toEqual(include);
});

test("press.recipients.filter", async () => {
	const values = random("press.recipients.filter");
	const list = makeRecipients(values);
	const { tool } = await openLetter(values, list);
	await tool.run("mail.edit-recipients", {
		filter: [{ field: "Company", comparison: "Is not blank" }],
	});
	expect(recordNames(tool)).toEqual([list.person(1).first, list.person(3).first]);
	const equal = list.person(2).city.toLowerCase();
	const part = list.person(3).city.slice(1);
	const kept = list.people.filter(
		({ city }) => city.toLowerCase() === equal || city.toLowerCase().includes(part),
	);
	await tool.run("mail.edit-recipients", {
		filter: [
			{ field: "City", comparison: "Equal to", compareTo: equal },
			{ field: "City", comparison: "Contains", compareTo: part, join: "Or" },
		],
	});
	expect(recordNames(tool)).toEqual(kept.map((person) => person.first));
});

test("press.recipients.edit", async () => {
	const values = random("press.recipients.edit");
	const list = makeRecipients(values);
	const { tool } = await openLetter(values, list);
	const twin = values.pick([1, 2, 3]);
	const company = `${word(values)} Books`;
	const added = {
		"First Name": list.person(twin).first,
		"Last Name": list.person(twin).last,
		City: word(values),
	};
	await tool.run("mail.edit-list", { change: [{ recipient: 2, values: { Company: company } }] });
	await tool.run("mail.edit-list", { add: [added] });
	const [first, second, third] = list.values;
	expect(mergeOf(tool).recipients.map((recipient) => recipient.values)).toEqual([
		first,
		{ ...second, Company: company },
		third,
		{ ...added, Company: "", Email: "" },
	]);
	expect(await tool.run("mail.find-duplicates")).toEqual([[twin, 4]]);
});

test("press.recipients.problems", async () => {
	const values = random("press.recipients.problems");
	const list = makeRecipients(values);
	const { tool } = await openLetter(values, list);
	const missing = values.int(5, 9);
	const field = word(values);
	const before = mergeOf(tool).recipients;
	expect(await problemAfter(tool, () => tool.run("mail.edit-list", { delete: [missing] }))).toBe(
		`There is no recipient ${missing}.`,
	);
	expect(
		await problemAfter(tool, () =>
			tool.run("mail.edit-list", { change: [{ recipient: 1, values: { [field]: "1" } }] }),
		),
	).toBe(`There is no field named ${field}.`);
	expect(mergeOf(tool).recipients).toEqual(before);
	expect(before.map((recipient) => recipient.values)).toEqual(list.values);
});
