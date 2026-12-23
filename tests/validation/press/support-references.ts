import type {
	HeadlessFile,
	PressNote,
	PressRange,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type BlockSpec,
	type Docx,
	findAll,
	type InlineSpec,
	type MadeChapters,
	type MadeDocument,
	type ParagraphSpec,
	type Press,
	paragraphsIn,
	type Source,
	textOf,
	writeDocx,
	type XmlElement,
} from "./support.ts";

// What the tests of links, fields, contents, notes and captions share: documents with notes and
// captions in them, codes as they are compared, what a table of contents lists, and today's date.

export { numberText } from "./docx-numbering.ts";

// Documents

/** What a made document gets at a paragraph: inlines at its end, blocks after it. */
interface Addition {
	readonly end?: readonly InlineSpec[];
	readonly after?: readonly BlockSpec[];
}

function added(block: BlockSpec, addition: Addition | undefined): BlockSpec[] {
	const { end = [], after = [] } = addition ?? {};
	if (typeof block === "object" && ("rows" in block || "xml" in block)) return [block];
	const paragraph: ParagraphSpec = typeof block === "string" ? { text: block } : block;
	const text = paragraph.text ?? "";
	return [
		{ ...paragraph, text: [...(typeof text === "string" ? [text] : text), ...end] },
		...after,
	];
}

/** `document` written again with what `additions` holds by the numbers its body paragraphs have. */
export function withAdditions(
	document: MadeDocument,
	additions: Readonly<Record<number, Addition>>,
): HeadlessFile {
	let number = 0;
	const blocks = document.spec.blocks.flatMap((block) => {
		if (typeof block === "object" && "rows" in block) return [block];
		number += 1;
		return added(block, additions[number]);
	});
	return { name: document.file.name, bytes: writeDocx({ ...document.spec, blocks }) };
}

/** A caption as reference.caption writes one, such as Figure 1 Pier, `text` holding the space before Pier. */
export function captionOf(label: string, number: number, text = ""): ParagraphSpec {
	const field = { field: `SEQ ${label} \\* ARABIC`, result: String(number) };
	return { style: "Caption", text: [`${label} `, field, text] };
}

// Fields

/** A field's code with one space wherever it has several. */
export function plainCode(code: string): string {
	return code.trim().replace(/\s+/g, " ");
}

/** The codes of the fields of the state or of a saved file, those that begin with `name` when it is given. */
export function codesOf(source: Source, name = ""): string[] {
	const { fields } = "state" in source ? source.state() : source;
	return fields.map((field) => plainCode(field.code)).filter((code) => code.startsWith(name));
}

/** The text a range within one body paragraph takes. */
export function textAtRange(source: Source, range: PressRange): string {
	const paragraph = paragraphsIn(source)[range.paragraph - 1];
	return paragraph === undefined ? "" : textOf(paragraph).slice(range.start, range.end);
}

// Tables of contents and of figures

/** The headings of a document of makeChapters down to `levels`, 1 or 2, in order. */
export function headingsOf(book: MadeChapters, levels: 1 | 2 = 2) {
	return Array.from({ length: book.count }, (_, index) => index + 1).flatMap((chapter) =>
		[1, 2].slice(0, levels).map((level) => {
			const { number, text } = book.paragraph(4 * chapter - 4 + level);
			return { chapter, level, number, text };
		}),
	);
}

/** The style and the text of each body paragraph after `paragraph`, without empty ones at the end. */
export function listedAfter(tool: Press, paragraph: number): { style: string; text: string }[] {
	const after = paragraphsIn(tool)
		.slice(paragraph)
		.map((each) => ({ style: each.style, text: textOf(each) }));
	return after.slice(0, after.findLastIndex((each) => each.text !== "") + 1);
}

/** The text of the body paragraphs in a style, in order. */
export function textsInStyle(tool: Press, style: string): string[] {
	return paragraphsIn(tool)
		.filter((paragraph) => paragraph.style === style)
		.map(textOf);
}

// Notes

/** Mark and text of each note, such as [["1", "First"], ["2", "Alpha"]]. */
export function marksAndTexts(notes: readonly PressNote[]): [string, string][] {
	return notes.map((note) => [note.mark, note.text]);
}

/** The notes of a kind in a saved file by their w:type, normal for those that are no separator. */
export function savedNotes(
	docx: Docx,
	kind: "footnote" | "endnote",
	type = "normal",
): XmlElement[] {
	const part = docx.related(docx.main, `${kind}s`);
	if (part === undefined) return [];
	return findAll(docx.xml(part), `w:${kind}`).filter(
		(note) => (note.attributes["w:type"] ?? "normal") === type,
	);
}

// Settings

/**
 * `tool` whose dialogs, when a setting named in `needs` is typed in, first get the settings that
 * enable it, so that a dialog which refuses a disabled control still takes it.
 */
export function enabling(
	tool: Press,
	needs: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
): Press {
	return {
		open: (files) => tool.open(files),
		save: (options) => tool.save(options),
		state: () => tool.state(),
		commands: () => tool.commands(),
		run: (command, args) => {
			const typed = args?.settings as Record<string, unknown> | undefined;
			if (command !== "dialog.settings" || typed === undefined) return tool.run(command, args);
			const first = Object.keys(typed).map((name) => needs[name] ?? {});
			return tool.run(command, { ...args, settings: Object.assign({}, ...first, typed) });
		},
	};
}

// Dates

/** What a date may read as: one text, or several where languages have two short forms of a month. */
type DateFormat = (day: Date) => string[];

/** The day a test runs on, which may change while it does. */
export class Today {
	private readonly started = new Date();

	/** What the date reads in a format on the day the test started and now. */
	in(format: DateFormat): string[] {
		return [this.started, new Date()].flatMap(format);
	}
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
	...["January", "February", "March", "April", "May", "June", "July"],
	...["August", "September", "October", "November", "December"],
];
const FRENCH_MONTHS = [
	...["janvier", "février", "mars", "avril", "mai", "juin", "juillet"],
	...["août", "septembre", "octobre", "novembre", "décembre"],
];

const two = (value: number) => String(value).padStart(2, "0");
const year = (day: Date) => day.getFullYear();
const month = (day: Date) => MONTHS[day.getMonth()] ?? "";
/** The month in short: three letters, and Sept beside Sep, as British English has both. */
const shortMonths = (day: Date) =>
	day.getMonth() === 8 ? ["Sep", "Sept"] : [month(day).slice(0, 3)];

/** The formats of Date and Time the criteria use, by the pictures the spec gives them. */
export const DATES = {
	"dd/MM/yyyy": (day) => [`${two(day.getDate())}/${two(day.getMonth() + 1)}/${year(day)}`],
	"M/d/yyyy": (day) => [`${day.getMonth() + 1}/${day.getDate()}/${year(day)}`],
	"yyyy-MM-dd": (day) => [`${year(day)}-${two(day.getMonth() + 1)}-${two(day.getDate())}`],
	"d MMMM yyyy": (day) => [`${day.getDate()} ${month(day)} ${year(day)}`],
	"dddd, d MMMM yyyy": (day) => [
		`${WEEKDAYS[day.getDay()]}, ${day.getDate()} ${month(day)} ${year(day)}`,
	],
	"d MMM. yy": (day) =>
		shortMonths(day).map((name) => `${day.getDate()} ${name}. ${two(year(day) % 100)}`),
	"MMM-yy": (day) => shortMonths(day).map((name) => `${name}-${two(year(day) % 100)}`),
	"d MMMM yyyy in French": (day) => [
		`${day.getDate()} ${FRENCH_MONTHS[day.getMonth()]} ${year(day)}`,
	],
} as const satisfies Record<string, DateFormat>;
