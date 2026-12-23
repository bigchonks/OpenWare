import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import { type Random, word } from "../../harness/seed.ts";
import type { ObjectSpec } from "./docx-objects.ts";
import type { BlockSpec, DocSpec, ParagraphSpec } from "./docx-spec.ts";
import { writeDocx } from "./docx-write.ts";

// fox.docx, report.docx, long.docx and shapes.docx as the spec's header describes them, and
// documents shaped like them with words, sizes and places drawn from the run's seed
// (tests/harness/seed.ts), so a tool cannot know them in advance.

const FOX_TEXT = "The quick brown fox jumps over the lazy dog.";

/** fox.docx: one Normal paragraph. */
export const FOX: DocSpec = { blocks: [FOX_TEXT] };

const item = (text: string): ParagraphSpec => ({ text, list: "bullets" });

/** report.docx: eleven body paragraphs and Table 1 on one page. */
export const REPORT: DocSpec = {
	blocks: [
		{ text: "Quarterly report", style: "Title" },
		{ text: "Introduction", style: "Heading 1" },
		FOX_TEXT,
		{ text: "Background", style: "Heading 2" },
		"Results were better than planned in every region.",
		{ text: "Results", style: "Heading 1" },
		item("North"),
		item("South"),
		item("West"),
		"Sales grew by 12 per cent.",
		{
			rows: [
				["Region", "Q1", "Q2"],
				["North", "10", "20"],
				["South", "30", "40"],
			],
		},
		"Thank you for reading.",
	],
};

/** Chapters that each start a page: Heading 1 with Page break before, Heading 2, then two Normal paragraphs. */
export function chapters(texts: readonly (readonly [string, string, string, string])[]): DocSpec {
	return {
		blocks: texts.flatMap(([title, section, first, second]): BlockSpec[] => [
			{ text: title, style: "Heading 1", pageBreakBefore: true },
			{ text: section, style: "Heading 2" },
			first,
			second,
		]),
	};
}

/** shapes.docx's paragraph and objects, back to front, with the text of the text box. */
export function shapes(text: string, objects: readonly ObjectSpec[]): DocSpec {
	return { blocks: [{ text: [...objects.map((object) => ({ object })), text] }] };
}

/** shapes.docx: Rectangle 1, Oval 2 and Text Box 3 in front of the text Shapes. */
export const SHAPES: readonly ObjectSpec[] = [
	{ name: "Rectangle 1", left: 100, top: 200, width: 150, height: 100, fill: "accent1" },
	{
		...{ name: "Oval 2", left: 320, top: 200, width: 100, height: 100, fill: "accent2" },
		geometry: "ellipse",
	},
	{
		...{ name: "Text Box 3", left: 100, top: 400, width: 200, height: 60, textBox: true },
		...{ line: { colour: "tx1", width: 0.5 }, text: ["Note"] },
	},
];

// Seeded documents

/** A word of a made document, with its offsets in its paragraph. */
export interface MadeWord {
	readonly text: string;
	readonly start: number;
	readonly end: number;
}

export interface MadeParagraph {
	/** Its number in the body, from 1. */
	readonly number: number;
	readonly style: string;
	readonly text: string;
	/** Its words in order, without the full stop. */
	readonly words: readonly MadeWord[];
}

/** A document made for the run and what it holds where. */
export interface MadeDocument {
	/** Named after a made-up word, such as kovami.docx. */
	readonly file: HeadlessFile;
	/** Its description, to write variants of it with writeDocx. */
	readonly spec: DocSpec;
	/** Its body paragraphs in order. */
	readonly paragraphs: readonly MadeParagraph[];
	/** The body paragraph with a number, from 1; throws when there is none. */
	paragraph(number: number): MadeParagraph;
	/** The word at a position, from 1, of a body paragraph; throws when there is none. */
	word(paragraph: number, position: number): MadeWord;
}

function wordsOf(text: string): MadeWord[] {
	return [...text.matchAll(/[^\s.]+/g)].map((found) => ({
		text: found[0],
		start: found.index,
		end: found.index + found[0].length,
	}));
}

/** Made-up words, none used twice in a document. */
class Words {
	private readonly values: Random;
	readonly taken: string[] = [];

	constructor(values: Random) {
		this.values = values;
	}

	/** One word with a capital, such as Kovami. */
	next(): string {
		const made = word(this.values, this.taken);
		this.taken.push(made);
		return made;
	}

	/** `count` words, the first with a capital, then a full stop. */
	sentence(count: number): string {
		const [first, ...rest] = Array.from({ length: count }, () => this.next());
		return `${[first, ...rest.map((each) => each.toLowerCase())].join(" ")}.`;
	}
}

/** A document written from `spec`, whose paragraphs' text is all plain strings, with what it holds. */
function made(words: Words, spec: DocSpec): MadeDocument {
	const paragraphs = spec.blocks
		.filter(
			(block): block is string | ParagraphSpec => typeof block === "string" || !("rows" in block),
		)
		.map((block, index): MadeParagraph => {
			const paragraph: ParagraphSpec = typeof block === "string" ? { text: block } : block;
			const inlines =
				typeof paragraph.text === "string" ? [paragraph.text] : (paragraph.text ?? []);
			const text = inlines.filter((inline) => typeof inline === "string").join("");
			const style = paragraph.style ?? (paragraph.list === undefined ? "Normal" : "List Paragraph");
			return { number: index + 1, style, text, words: wordsOf(text) };
		});
	const paragraph = (number: number) => {
		const found = paragraphs[number - 1];
		if (found === undefined) throw new Error(`The made document has no paragraph ${number}`);
		return found;
	};
	return {
		file: { name: `${words.next().toLowerCase()}.docx`, bytes: writeDocx(spec) },
		spec,
		paragraphs,
		paragraph,
		word: (number, position) => {
			const found = paragraph(number).words[position - 1];
			if (found === undefined) throw new Error(`Paragraph ${number} has no word ${position}`);
			return found;
		},
	};
}

/** A document like fox.docx: one Normal paragraph of seven made-up words and a full stop, which fits on one line. */
export function makeLine(values: Random): MadeDocument {
	const words = new Words(values);
	return made(words, { blocks: [words.sentence(7)] });
}

/** A made document shaped like report.docx. */
export interface MadeReport extends MadeDocument {
	/** Table 1's texts, row by row: a header row and a first column of words, the rest whole numbers from 10 to 99. */
	readonly table: readonly (readonly string[])[];
	/** The numbers of the bulleted paragraphs, 7 to 9. */
	readonly list: readonly number[];
}

/**
 * A document shaped like report.docx with everything drawn from `values`: 1 Title of two words;
 * 2 Heading 1; 3 Normal, nine words; 4 Heading 2; 5 Normal, eight words; 6 Heading 1; 7 to 9 a
 * bulleted list, one word each; 10 Normal, six words; Table 1, 3 x 3; 11 Normal, four words.
 */
export function makeDocument(values: Random): MadeReport {
	const words = new Words(values);
	const number = () => String(values.int(10, 99));
	const table = [
		[words.next(), words.next(), words.next()],
		[words.next(), number(), number()],
		[words.next(), number(), number()],
	];
	const spec: DocSpec = {
		blocks: [
			{ text: `${words.next()} ${words.next().toLowerCase()}`, style: "Title" },
			{ text: words.next(), style: "Heading 1" },
			words.sentence(9),
			{ text: words.next(), style: "Heading 2" },
			words.sentence(8),
			{ text: words.next(), style: "Heading 1" },
			item(words.next()),
			item(words.next()),
			item(words.next()),
			words.sentence(6),
			{ rows: table },
			words.sentence(4),
		],
	};
	return { ...made(words, spec), table, list: [7, 8, 9] };
}

/** A made document shaped like long.docx: chapter n's title is paragraph 4n - 3 and starts page n. */
export interface MadeChapters extends MadeDocument {
	readonly count: number;
	/** The word that stands once in each chapter, in its first Normal paragraph, and nowhere else. */
	readonly shared: string;
}

/** A document like long.docx with `count` chapters, five unless given: a title of two words, a section of two, then two Normal paragraphs of about 45 words. */
export function makeChapters(values: Random, count = 5): MadeChapters {
	const words = new Words(values);
	const shared = words.next().toLowerCase();
	const two = () => `${words.next()} ${words.next().toLowerCase()}`;
	const texts = Array.from({ length: count }, (): [string, string, string, string] => {
		const first = [
			words.sentence(20),
			`${words.next()} ${shared} ${words.sentence(3).toLowerCase()}`,
		];
		return [two(), two(), [...first, words.sentence(20)].join(" "), words.sentence(45)];
	});
	return { ...made(words, chapters(texts)), count, shared };
}

/** A made document shaped like shapes.docx. */
export interface MadeShapes extends MadeDocument {
	/** Rectangle 1, Oval 2 and Text Box 3 with their frames from the page's corner, none overlapping. */
	readonly objects: readonly ObjectSpec[];
	/** The one word Text Box 3 holds. */
	readonly note: string;
}

/** A document like shapes.docx: the same three objects at other places and sizes, whole points, round other words. */
export function makeShapes(values: Random): MadeShapes {
	const words = new Words(values);
	const note = words.next();
	const objects = SHAPES.map((shape, index): ObjectSpec => {
		const wide = index === 2;
		const width = values.int(wide ? 150 : 80, wide ? 300 : 180);
		const placed = {
			left: (index === 1 ? 310 : 80) + values.int(0, 40),
			top: (wide ? 420 : 160) + values.int(0, 60),
			width,
			height: wide ? values.int(50, 100) : values.int(60, 180),
		};
		return { ...shape, ...placed, ...(wide ? { text: [note] } : {}) };
	});
	return { ...made(words, shapes(words.next(), objects)), objects, note };
}
