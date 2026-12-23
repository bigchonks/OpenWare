import type {
	HeadlessFile,
	PressContentControl,
	PressListedSource,
	PressSourceLists,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type Docx,
	descendants,
	find,
	type MadeDocument,
	type Press,
	paragraphsIn,
	place,
	placeAtEnd,
	type random,
	rangeAt,
	runsBetween,
	saveDocx,
	selectText,
	textAt,
	textIn,
	textOf,
	word,
	writeDocx,
	type XmlElement,
} from "./support.ts";

// What the tests of citations, bibliographies, indexes, tables of authorities, building blocks and
// content controls share: made-up sources, citing them, and reading what a saved file holds.

type Values = ReturnType<typeof random>;

// Made-up names

/** Made-up words no two of which start with the same three letters, so that no two sources get tags alike. */
export class Cast {
	readonly values: Values;
	private readonly taken: string[];
	private readonly starts = new Set<string>();

	/** `document`'s words are not used again. */
	constructor(values: Values, document?: MadeDocument) {
		this.values = values;
		this.taken = (document?.paragraphs ?? []).flatMap((each) => each.words.map((one) => one.text));
	}

	/** A word with a capital, such as Kovami. */
	next(): string {
		for (;;) {
			const made = word(this.values, this.taken);
			const start = made.slice(0, 3);
			if (this.starts.has(start)) continue;
			this.starts.add(start);
			return made;
		}
	}

	/** `count` words in alphabetical order. */
	sorted(count: number): string[] {
		return Array.from({ length: count }, () => this.next()).sort();
	}

	person(last = this.next()): Person {
		const first = this.next();
		return { last, first, initial: first.charAt(0), name: `${last}, ${first}` };
	}

	/** A book by `person`; its title, city and publisher are made up. */
	book(person: Person, year = this.year()): Book {
		const [title, city, publisher] = [this.next(), this.next(), `${this.next()} Press`];
		const tag = tagOf(person.last, year);
		return { type: "Book", author: person.name, title, year, city, publisher, person, tag };
	}

	year(): string {
		return String(this.values.int(1990, 2025));
	}
}

export interface Person {
	readonly last: string;
	readonly first: string;
	readonly initial: string;
	/** As Author takes it: Last, First. */
	readonly name: string;
}

/** The arguments of reference.add-source for a book, its author, and the tag it gets. */
export interface Book {
	readonly type: "Book";
	readonly author: string;
	readonly title: string;
	readonly year: string;
	readonly city: string;
	readonly publisher: string;
	readonly person: Person;
	readonly tag: string;
}

/** Names in one text as Author takes them. */
export function names(...people: readonly Person[]): string {
	return people.map((person) => person.name).join("; ");
}

/** The tag a source gets by itself: three letters of the first last name and the year's last two digits. */
export function tagOf(last: string, year: string): string {
	return last.slice(0, 3) + year.slice(-2);
}

// Citing

/** Adds a source and cites it at the cursor, or only adds it with cite false; a Book's own `person` and `tag` are not sent. */
export async function addSource(tool: Press, source: object): Promise<void> {
	const { person, tag, ...args } = source as Record<string, unknown>;
	await tool.run("reference.add-source", args);
}

/** `document` with `count` more spaces at the end of paragraph 1: room for citations a space apart. */
export function withRoom(document: MadeDocument, count: number): HeadlessFile {
	const text = document.paragraph(1).text + " ".repeat(count);
	return { name: document.file.name, bytes: writeDocx({ blocks: [text] }) };
}

/** Runs each action, which cites something, after one of the spaces withRoom left, so that the citations stand in this order with a space between. */
export async function citeInTurn(
	tool: Press,
	...actions: readonly (() => Promise<unknown>)[]
): Promise<void> {
	for (const [index, cite] of actions.entries()) {
		const left = actions.length - 1 - index;
		await place(tool, 1, textAt(tool, 1).length - left);
		await cite();
	}
}

/** Puts the cursor in the last citation of a paragraph that ends in one, before its last character but one. */
export async function placeInCitation(tool: Press, paragraph = 1): Promise<void> {
	await place(tool, paragraph, textAt(tool, paragraph).length - 2);
}

export async function chooseStyle(tool: Press, style: string): Promise<void> {
	await tool.run("reference.citation-style", { style });
}

/** The paragraphs in the style Bibliography that hold text. */
export function entries(tool: Press): string[] {
	return paragraphsIn(tool)
		.filter((paragraph) => paragraph.style === "Bibliography")
		.map(textOf)
		.filter((text) => text !== "");
}

/** Whether each character of `text` in a paragraph is in italics: true, false, or mixed. */
export function italics(tool: Press, paragraph: number, text: string): boolean | "mixed" {
	const { start, end } = rangeAt(tool, paragraph, text);
	const line = paragraphsIn(tool)[paragraph - 1] ?? { runs: [] };
	const found = new Set(runsBetween(line, start, end).map((run) => run.italic));
	return found.size === 1 ? found.has(true) : "mixed";
}

export async function listSources(
	tool: Press,
	args: Readonly<Record<string, string>> = {},
): Promise<PressSourceLists> {
	return (await tool.run("reference.list-sources", { ...args })) as PressSourceLists;
}

export function tags(sources: readonly PressListedSource[]): string[] {
	return sources.map((source) => source.tag);
}

// Saved files

/** The codes of the fields named `name`, such as CITATION, in the order of the text, spaces between words as one. */
export function codesOf(docx: Docx, name: string): string[] {
	return docx.fields
		.map((field) => field.code.replace(/ +/g, " "))
		.filter((code) => code.split(" ")[0] === name);
}

/** The codes of the fields named `name` in the file the document saves as now. */
export async function savedCodes(tool: Press, name: string): Promise<string[]> {
	return codesOf(await saveDocx(tool), name);
}

/** The code of the first complex field named `name` in the body, a tab in it read whether it is a character or a w:tab. */
export function codeWithTabs(docx: Docx, name: string): string {
	const codes: string[] = [];
	let open: string | null = null;
	for (const piece of descendants(docx.document, "w:r").flatMap((run) => run.children)) {
		const mark = piece.name === "w:fldChar" ? piece.attributes["w:fldCharType"] : undefined;
		if (mark === "begin") open = "";
		else if (mark !== undefined && open !== null) {
			codes.push(open.trim().replace(/ +/g, " "));
			open = null;
		} else if (open !== null) open += piece.name === "w:tab" ? "\t" : textIn(piece);
	}
	const found = codes.find((code) => code.split(" ")[0] === name);
	if (found === undefined) throw new Error(`The body has no field ${name}: ${codes.join(", ")}`);
	return found;
}

/** The b:Sources element of the file's custom XML part. */
export function savedSources(docx: Docx): XmlElement {
	const roots = docx.paths
		.filter((path) => path.startsWith("customXml/") && path.endsWith(".xml"))
		.map((path) => docx.xml(path));
	const found = roots.find((root) => root.name === "b:Sources");
	if (found === undefined) throw new Error("The file has no custom XML part with b:Sources");
	return found;
}

/** The w:sdt elements of the body, each with what its w:sdtPr and w:sdtContent hold. */
export function savedControls(docx: Docx) {
	return descendants(docx.document, "w:sdt").map((xml) => ({
		properties: find(xml, "w:sdtPr"),
		content: find(xml, "w:sdtContent"),
	}));
}

/** The first w:sdt whose w:sdtPr holds an element named `name`, such as w:text; throws when none does. */
export function controlWith(docx: Docx, name: string) {
	for (const { properties, content } of savedControls(docx)) {
		const element = find(properties, name);
		if (element !== undefined) return { properties, content, element };
	}
	throw new Error(`No w:sdt has ${name} in its w:sdtPr`);
}

// Indexes and tables of authorities

/** The paragraphs whose style passes `is`, as [style, text], those without text left out. */
export function styled(tool: Press, is: (style: string) => boolean): [string, string][] {
	return paragraphsIn(tool)
		.filter((paragraph) => is(paragraph.style))
		.map((paragraph): [string, string] => [paragraph.style, textOf(paragraph)])
		.filter(([, text]) => text !== "");
}

/** The paragraphs of the document's indexes. */
export function indexEntries(tool: Press): [string, string][] {
	return styled(tool, (style) => /^Index \d$/.test(style));
}

/** The paragraphs of the document's tables of authorities, headings included. */
export function authorities(tool: Press): [string, string][] {
	return styled(tool, (style) => style === "TOA Heading" || style === "Table of Authorities");
}

/** Selects the first `text` of a paragraph and marks it with the command. */
export async function mark(
	tool: Press,
	command: "reference.mark-index-entry" | "reference.mark-authority",
	at: { readonly paragraph: number; readonly text: string },
	args: Readonly<Record<string, unknown>> = {},
): Promise<unknown> {
	await selectText(tool, at.paragraph, at.text);
	return await tool.run(command, { ...args });
}

/** Inserts what the command makes at the end of a paragraph. */
export async function insertAfter(
	tool: Press,
	paragraph: number,
	command: string,
	args: Readonly<Record<string, unknown>> = {},
): Promise<void> {
	await placeAtEnd(tool, paragraph);
	await tool.run(command, { ...args });
}

/** 1, 2, 3 and so on up to `count`, as an index lists pages. */
export function pagesTo(count: number): string {
	return Array.from({ length: count }, (_, index) => index + 1).join(", ");
}

// Content controls

/** The document's only content control; throws when there is none or more than one. */
export function onlyControl(tool: Press): PressContentControl {
	const { contentControls } = tool.state();
	const [first] = contentControls;
	if (first === undefined || contentControls.length > 1) {
		throw new Error(
			`There is not one content control: ${contentControls.map((each) => each.kind).join(", ")}`,
		);
	}
	return first;
}

export async function insertControl(tool: Press, kind: string): Promise<void> {
	await tool.run("insert.content-control", { kind });
}

export async function type(tool: Press, text: string): Promise<void> {
	await tool.run("text.type", { text });
}

/** Runs a command whose control is disabled, which may reject or not. */
export async function runDisabled(
	tool: Press,
	command: string,
	args: Readonly<Record<string, unknown>> = {},
): Promise<void> {
	await tool.run(command, { ...args }).catch(() => undefined);
}

/** A made-up date as yyyy-mm-dd and its parts. */
export function madeDate(values: Values) {
	const [year, month, day] = [values.int(2027, 2060), values.int(1, 12), values.int(1, 28)];
	const two = (value: number) => String(value).padStart(2, "0");
	return { year, month, day, iso: `${year}-${two(month)}-${two(day)}`, two };
}
