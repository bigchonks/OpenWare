import type {
	HeadlessFile,
	PressMailMerge,
	PressMergedDocument,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import { makeLine, newDocument, openFile, type Press, place, textAt, word } from "./support.ts";

// What the tests of press.mail-merge to press.labels share: lists of recipients like people.csv
// made for the run, main documents that use them, and what a merge leaves.

export const FIELDS = ["First Name", "Last Name", "Company", "City", "Email"] as const;

export interface Person {
	readonly first: string;
	readonly last: string;
	/** "" for the one without a company. */
	readonly company: string;
	readonly city: string;
	readonly email: string;
}

export interface MadeList {
	/** A comma-separated file named after a made-up word, its first row FIELDS. */
	readonly file: HeadlessFile;
	readonly people: readonly Person[];
	/** The recipients' data as state().mailMerge gives it. */
	readonly values: readonly Record<string, string>[];
	/** Recipient `number`, from 1; throws when there is none. */
	person(number: number): Person;
}

const valuesOf = (person: Person): Record<string, string> => ({
	"First Name": person.first,
	"Last Name": person.last,
	Company: person.company,
	City: person.city,
	Email: person.email,
});

/** A list like people.csv, made of words no two of which are alike: recipient `blank` has no company, and the cities are not in alphabetical order. */
export function makeRecipients(
	values: Random,
	{ count = 3, blank = 2 }: { readonly count?: number; readonly blank?: number } = {},
): MadeList {
	const taken: string[] = [];
	const next = () => {
		const made = word(values, taken);
		taken.push(made);
		return made;
	};
	const cities = Array.from({ length: count }, next).sort();
	const [lowest = "", second = "", ...others] = cities;
	const placed = [second, lowest, ...values.shuffle(others)];
	const people = placed.map((city, index): Person => {
		const first = next();
		const company = index + 1 === blank ? "" : `${next()} Ltd`;
		return { first, last: next(), company, city, email: `${first.toLowerCase()}@example.com` };
	});
	const rows = people.map((person) => Object.values(valuesOf(person)));
	const text = [FIELDS, ...rows].map((row) => `${row.join(",")}\n`).join("");
	return {
		file: { name: `${next().toLowerCase()}.csv`, bytes: new TextEncoder().encode(text) },
		people,
		values: people.map(valuesOf),
		person: (number) => {
			const found = people[number - 1];
			if (found === undefined) throw new Error(`The made list has no recipient ${number}`);
			return found;
		},
	};
}

/** Makes the open document a main document with the list as its recipients. */
export async function startMerge(
	tool: Press,
	list: { readonly file: HeadlessFile },
	type: PressMailMerge["type"] = "Letters",
): Promise<void> {
	await tool.run("mail.start", { type });
	await tool.run("mail.select-recipients", { files: [list.file] });
}

/** A new document that is a main document with the list as its recipients. */
export async function newMainDocument(
	list: { readonly file: HeadlessFile },
	type?: PressMailMerge["type"],
): Promise<Press> {
	const tool = await newDocument();
	await startMerge(tool, list, type);
	return tool;
}

/** A document like fox.docx open as a Letters main document, with its text and its name without the extension. */
export async function openLetter(values: Random, list: { readonly file: HeadlessFile }) {
	const line = makeLine(values);
	const tool = await openFile(line.file);
	await startMerge(tool, list);
	return { tool, text: line.paragraph(1).text, stem: line.file.name.replace(/\.docx$/, "") };
}

/** Puts the merge field First Name, then `after`, at the document's start. */
export async function startWithName(tool: Press, after = ""): Promise<void> {
	await place(tool, 1);
	await tool.run("mail.insert-field", { field: "First Name" });
	if (after !== "") await tool.run("text.type", { text: after });
}

/** The merge the state gives; throws when the document has none. */
export function mergeOf(tool: Press): PressMailMerge {
	const { mailMerge } = tool.state();
	if (mailMerge === null) throw new Error("The document is no main document of a merge");
	return mailMerge;
}

/** The first names of the records in their order, from the list's recipients by their numbers. */
export function recordNames(tool: Press): string[] {
	const { records, recipients } = mergeOf(tool);
	return records.map(
		(number) =>
			recipients.find((recipient) => recipient.number === number)?.values["First Name"] ?? "",
	);
}

/** The first name of the current record. */
export function currentName(tool: Press): string | undefined {
	return recordNames(tool)[(mergeOf(tool).record ?? 0) - 1];
}

/** Merges to a new document, discarding the main document's unsaved changes. */
export async function finish(
	tool: Press,
	args: Readonly<Record<string, unknown>> = {},
): Promise<PressMergedDocument> {
	const merged = await tool.run("mail.finish-document", { ...args, unsaved: "discard" });
	return merged as PressMergedDocument;
}

/** The lines an address block or a greeting shows in paragraph 1. */
export function linesOf(tool: Press): string[] {
	return textAt(tool, 1).split("\v");
}

/** Text without its white space, which a PDF's pieces do not keep. */
export function joined(text: string): string {
	return text.replace(/\s+/g, "");
}
