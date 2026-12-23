import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type DocSpec,
	type DocxParagraph,
	type DocxRun,
	descendants,
	find,
	type InlineSpec,
	isOn,
	type MadeDocument,
	type MadeReport,
	type MadeWord,
	makeDocument,
	makeLine,
	numberAt,
	openFile,
	type ParagraphSpec,
	type Press,
	type RunSpec,
	random,
	runsBetween,
	select,
	textOf,
	writeDocx,
	type XmlElement,
} from "./support.ts";

// What the tests of Press's text features share (press.undo to press.special-typing): made
// documents with formatting of their own, and which characters or words of a paragraph look or are
// saved in some way, however the text is cut into runs.

/** A session with a document like fox.docx made for the test `id` open, with the test's values. */
export async function openLine(id: string) {
	const values = random(id);
	const line = makeLine(values);
	const { text, words } = line.paragraph(1);
	return {
		values,
		line,
		text,
		words: words.map((each) => each.text),
		tool: await openFile(line.file),
	};
}

/** A session with a document like report.docx made for the test `id` open, with the test's values. */
export async function openReport(id: string) {
	const values = random(id);
	const report = makeDocument(values);
	return { values, report, tool: await openFile(report.file) };
}

/** Words in one line with a full stop, as a made line is written. */
export const sentence = (words: readonly string[]): string => `${words.join(" ")}.`;

/** `words` without the one at `index`, from 0. */
export const without = (words: readonly string[], index: number): string[] =>
	words.filter((_, at) => at !== index);

/** `words` with `added` before the one at `index`, from 0. */
export const inserted = (words: readonly string[], index: number, added: string): string[] => [
	...words.slice(0, index),
	added,
	...words.slice(index),
];

/** A line whose seven words start with seven different letters and share no four letters in a row. */
export function makeDistinctLine(values: Random): MadeDocument {
	for (;;) {
		const line = makeLine(values);
		const words = line.paragraph(1).words.map((each) => each.text.toLowerCase());
		const parts = words.flatMap((each) => [each.slice(0, 4), each.slice(1, 5), each.slice(2)]);
		if (new Set(words.map((each) => each[0])).size === 7 && new Set(parts).size === parts.length) {
			return line;
		}
	}
}

/** Selects a word of a made document, or from one word to a later one, in paragraph 1 unless another is named. */
export async function selectWord(
	tool: Press,
	from: MadeWord,
	paragraph = 1,
	to: MadeWord = from,
): Promise<void> {
	await select(tool, { paragraph, start: from.start, to: paragraph, end: to.end });
}

/** Runs a command that is disabled now: it may reject or not. */
export async function runDisabled(
	tool: Press,
	command: string,
	args: Readonly<Record<string, unknown>> = {},
): Promise<void> {
	await tool.run(command, { ...args }).catch(() => undefined);
}

/** Types each piece in turn, as keys pressed one after the other. */
export async function typeEach(tool: Press, ...pieces: readonly string[]): Promise<void> {
	for (const text of pieces) await tool.run("text.type", { text });
}

// Documents

type Format = Omit<RunSpec, "text">;

/** `text` with the stretches given in formatting of their own, in the order of the text. */
export function formatted(
	text: string,
	...stretches: readonly { readonly on: Pick<MadeWord, "start" | "end">; readonly as: Format }[]
): InlineSpec[] {
	let at = 0;
	const pieces = stretches.flatMap(({ on, as }): InlineSpec[] => {
		const before = text.slice(at, on.start);
		at = on.end;
		return [before, { ...as, text: text.slice(on.start, on.end) }];
	});
	return [...pieces, text.slice(at)].filter((piece) => piece !== "");
}

/** A made document with some of its body paragraphs, by their number, and the document described otherwise. */
export function variant(
	made: MadeDocument,
	changes: Readonly<Record<number, Partial<ParagraphSpec>>>,
	spec: Partial<DocSpec> = {},
): HeadlessFile {
	let number = 0;
	const blocks = made.spec.blocks.map((block) => {
		if (typeof block !== "string" && ("rows" in block || "xml" in block)) return block;
		number += 1;
		return { ...(typeof block === "string" ? { text: block } : block), ...changes[number] };
	});
	return { name: made.file.name, bytes: writeDocx({ ...made.spec, blocks, ...spec }) };
}

/** A document like report.docx whose paragraph 7 and row 2, column 1 of Table 1 hold the same word, as North does. */
export function makeShared(values: Random): {
	report: MadeReport;
	shared: string;
	file: HeadlessFile;
} {
	const report = makeDocument(values);
	const shared = report.paragraph(7).text;
	const blocks = report.spec.blocks.map((block) =>
		typeof block !== "string" && "rows" in block
			? { rows: report.table.map((row, index) => (index === 1 ? [shared, ...row.slice(1)] : row)) }
			: block,
	);
	return { report, shared, file: { name: report.file.name, bytes: writeDocx({ blocks }) } };
}

// What text looks like

interface Runs<Run> {
	readonly runs: readonly Run[];
}

/** The offsets, from start to end, of each stretch of a paragraph whose characters pass `test`. */
export function stretches<Run extends { readonly text: string }>(
	paragraph: Runs<Run>,
	test: (run: Run) => boolean,
): [number, number][] {
	const found: [number, number][] = [];
	let at = 0;
	for (const run of paragraph.runs) {
		const end = at + run.text.length;
		const last = found.at(-1);
		if (test(run) && end > at) {
			if (last?.[1] === at) last[1] = end;
			else found.push([at, end]);
		}
		at = end;
	}
	return found;
}

/** The words of a paragraph whose characters pass `test`, in order; one of which only a part does says so. The spaces between words are not looked at. */
export function wordsWhere<Run extends { readonly text: string }>(
	paragraph: Runs<Run>,
	test: (run: Run) => boolean,
): string[] {
	return [...textOf(paragraph).matchAll(/[^\s.]+/g)].flatMap((word) => {
		const runs = runsBetween(paragraph, word.index, word.index + word[0].length);
		if (runs.every(test)) return [word[0]];
		return runs.some(test) ? [`${word[0]} in part`] : [];
	});
}

/** The runs of a stretch of a saved paragraph; throws when it holds none, so that checks of every run check something. */
export function savedRuns(
	paragraph: DocxParagraph,
	on: Pick<MadeWord, "start" | "end">,
): DocxRun[] {
	const runs = runsBetween(paragraph, on.start, on.end);
	if (runs.length === 0) throw new Error(`There is no text from ${on.start} to ${on.end}`);
	return runs;
}

/** Whether a saved run has a property switched on, such as w:b. */
export const has =
	(property: string) =>
	(run: DocxRun): boolean =>
		isOn(run.properties[property]);

/** Whether a saved run has a property with this w:val, such as w:vertAlign subscript. */
export const hasValue =
	(property: string, value: string) =>
	(run: DocxRun): boolean =>
		run.properties[property]?.attributes["w:val"] === value;

// Effects (w14 properties)

/** An effect as saved: the element, or undefined when there is none or it only says there is none. */
export function effectOf(run: DocxRun, name: string): XmlElement | undefined {
	const effect = run.properties[name];
	return find(effect, "w14:noFill") === undefined ? effect : undefined;
}

/** The colour an effect is in: a theme colour as a:schemeClr names it, or #RRGGBB; null when it has none. */
export function effectColour(effect: XmlElement | undefined): string | null {
	const [theme] = descendants(effect, "w14:schemeClr");
	if (theme !== undefined) return theme.attributes["w14:val"] ?? null;
	const [own] = descendants(effect, "w14:srgbClr");
	return own === undefined ? null : `#${(own.attributes["w14:val"] ?? "").toUpperCase()}`;
}

/** A number an effect sets, such as w14:dist; 0 when it leaves it out. */
export const effectNumber = (effect: XmlElement | undefined, name: string): number =>
	numberAt(effect, name) ?? 0;
