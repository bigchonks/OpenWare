import { expect } from "vitest";
import type {
	HeadlessFile,
	HeadlessSession,
	PressBlock,
	PressCellIn,
	PressIn,
	PressObject,
	PressPlace,
	PressRange,
	PressSaveOptions,
	PressState,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import { expectNear } from "../../harness/office/session.ts";
import { fixture, opened, session } from "../../harness/validation.ts";
import { allObjects, type DocxObject } from "./docx-drawing.ts";
import { type Docx, readDocx } from "./docx-read.ts";
import type { DocxBlock } from "./docx-text.ts";

// What every Press test needs: sessions with a new document, a fixture or a seeded document open,
// the paragraphs, tables, cells and objects of the state or of a saved file, placing the cursor and
// selecting, and the spec's tolerances. The files beside this one write documents (docx-write.ts,
// document.ts) and read saved ones (docx-read.ts); what tests use of them is exported here, so
// tests import from this file alone. make-fixtures.ts makes product/fixtures/press/ again.

export type Press = HeadlessSession<PressState>;

export { png, unzip } from "../../harness/office/binary.ts";
export { darker, lighter, themeColourName } from "../../harness/office/colour.ts";
export { compoundStreams, isCompoundFile } from "../../harness/office/compound.ts";
export { openPackage, packageProblems } from "../../harness/office/package.ts";
export {
	dialogSettings,
	expectNear,
	expectSettings,
	problemAfter,
} from "../../harness/office/session.ts";
export { HARBOR, OPENWARE, readTheme, TEAL, themeFile } from "../../harness/office/theme.ts";
export {
	descendants,
	find,
	findAll,
	numberAt,
	parseXml,
	textIn,
	type XmlElement,
} from "../../harness/office/xml.ts";
export { random, word } from "../../harness/seed.ts";
export * from "./document.ts";
export { allObjects, type DocxObject } from "./docx-drawing.ts";
export type { LevelSpec } from "./docx-lists.ts";
export type { ObjectSpec } from "./docx-objects.ts";
export * from "./docx-read.ts";
export type * from "./docx-spec.ts";
export { type DocxStyle, isOn } from "./docx-styles.ts";
export type * from "./docx-text.ts";
export { writeDocx } from "./docx-write.ts";
export { fixture };

/** The spec's tolerances: lengths within 0.1 pt, and "about" within 1 pt, 1 degree and 2 %. Line spacing in lines is given to 0.01. */
export const TOLERANCE = { length: 0.1, about: 1, angle: 1, share: 0.02, lines: 0.01 } as const;

// Sessions

/** Press with a new document, as file.new makes it: the spec's "a new document", Document1. */
export async function newDocument(): Promise<Press> {
	const tool = await session<PressState>();
	await tool.run("file.new");
	return tool;
}

/** Press with a fixture of product/fixtures/press/ open, such as fox.docx. */
export function openFixture(name: string): Promise<Press> {
	return opened<PressState>(name);
}

/** Press with `file` open, such as a document made for the run: makeDocument(values).file. */
export async function openFile(file: HeadlessFile): Promise<Press> {
	const tool = await session<PressState>();
	await tool.open([file]);
	return tool;
}

/** Saves as save() does with `options`, File > Save by default, and reads the document or template saved. */
export async function saveDocx(tool: Press, options: PressSaveOptions = {}): Promise<Docx> {
	return readDocx(await tool.save({ ...options }));
}

// Texts. Each helper takes the tool, for its state now, or a saved file read by saveDocx, which
// holds the same shapes; `where` names the text as text.place's `in` does, the body when left out.

/** What the text helpers read: the tool or a saved file. */
export type Source = Press | Docx;

type BlockOf<From extends Source> = From extends Docx ? DocxBlock : PressBlock;
type ParagraphOf<From extends Source> = Extract<BlockOf<From>, { kind: "paragraph" }>;
type TableOf<From extends Source> = Extract<BlockOf<From>, { kind: "table" }>;

const sameText = (one: PressIn | null, other: PressIn | null): boolean =>
	one === other ||
	(one !== null &&
		other !== null &&
		Object.keys({ ...one, ...other }).every((key) => {
			const [mine, theirs] = [one, other].map((place) => (place as Record<string, unknown>)[key]);
			if (key !== "in") return mine === theirs;
			return sameText((mine ?? null) as PressIn | null, (theirs ?? null) as PressIn | null);
		}));

function everyBlock(source: Source, where: PressIn | null): readonly (PressBlock | DocxBlock)[] {
	const from = "state" in source ? source.state() : source;
	if (where === null) return from.body;
	if ("table" in where) return cellAt(source, where).blocks;
	const found = from.texts.find((text) => sameText(text.in, where));
	if (found !== undefined) return found.blocks;
	throw new Error(
		`There is no text ${JSON.stringify(where)}; there are ${from.texts.map((text) => JSON.stringify(text.in)).join(", ")}`,
	);
}

/** The paragraphs and tables of a text, in order. */
export function blocksIn<From extends Source>(source: From, where?: PressIn | null) {
	return everyBlock(source, where ?? null) as readonly BlockOf<From>[];
}

/** The paragraphs of a text, those inside its tables left out, as the spec counts them. */
export function paragraphsIn<From extends Source>(source: From, where?: PressIn | null) {
	return blocksIn(source, where).filter(
		(block): block is ParagraphOf<From> => block.kind === "paragraph",
	);
}

/** Paragraph `number`, from 1, of a text; throws when there is none. */
export function paragraphAt<From extends Source>(
	source: From,
	number: number,
	where?: PressIn | null,
) {
	const paragraphs = paragraphsIn(source, where);
	const found = paragraphs[number - 1];
	if (found === undefined)
		throw new Error(`There is no paragraph ${number}; there are ${paragraphs.length}`);
	return found;
}

/** A paragraph's text as its offsets count it. */
export function textOf(paragraph: { readonly runs: readonly { readonly text: string }[] }): string {
	return paragraph.runs.map((run) => run.text).join("");
}

/** The text of paragraph `number` of a text. */
export function textAt(source: Source, number: number, where?: PressIn | null): string {
	return textOf(paragraphAt(source, number, where));
}

/** The text of each paragraph of a text, in order. */
export function textsIn(source: Source, where?: PressIn | null): string[] {
	return paragraphsIn(source, where).map(textOf);
}

/** The style of each paragraph of a text, in order. */
export function stylesIn(source: Source, where?: PressIn | null): string[] {
	return paragraphsIn(source, where).map((paragraph) => paragraph.style);
}

/** Table `number`, from 1, of a text; throws when there is none. */
export function tableAt<From extends Source>(source: From, number: number, where?: PressIn | null) {
	const tables = blocksIn(source, where).filter(
		(block): block is TableOf<From> => block.kind === "table",
	);
	const found = tables[number - 1];
	if (found === undefined)
		throw new Error(`There is no table ${number}; there are ${tables.length}`);
	return found;
}

/** The number of tables of a text. */
export function tableCount(source: Source, where?: PressIn | null): number {
	return blocksIn(source, where).filter((block) => block.kind === "table").length;
}

/** The cell at a place, such as {table: 1, row: 2, column: 1}; throws when there is none. */
export function cellAt<From extends Source>(source: From, place: PressCellIn) {
	const { table, row, column } = place;
	const found = tableAt(source, table, place.in).rows[row - 1]?.cells[column - 1];
	if (found === undefined) throw new Error(`Table ${table} has no cell ${row}, ${column}`);
	return found;
}

/** A table's texts row by row, a cell's paragraphs joined by "\n". */
export function tableTexts(table: {
	readonly rows: readonly {
		readonly cells: readonly { readonly blocks: readonly (PressBlock | DocxBlock)[] }[];
	}[];
}): string[][] {
	return table.rows.map((row) =>
		row.cells.map((cell) =>
			cell.blocks
				.flatMap((block) => (block.kind === "paragraph" ? [textOf(block)] : []))
				.join("\n"),
		),
	);
}

/** The parts of a paragraph's runs from offset `start` to `end`, each with its formatting: what text there looks like. */
export function runsBetween<Run extends { readonly text: string }>(
	paragraph: { readonly runs: readonly Run[] },
	start: number,
	end: number,
): Run[] {
	let at = 0;
	return paragraph.runs.flatMap((run) => {
		const from = at;
		at += run.text.length;
		const text = run.text.slice(Math.max(0, start - from), Math.max(0, end - from));
		return text === "" ? [] : [{ ...run, text }];
	});
}

/** The first place of `text` in paragraph `number`, as text.select takes it; throws when it is not there. */
export function rangeAt(
	source: Source,
	number: number,
	text: string,
	where?: PressIn | null,
): PressRange {
	const start = textAt(source, number, where).indexOf(text);
	if (start < 0) {
		throw new Error(`Paragraph ${number} does not hold ${text}: ${textAt(source, number, where)}`);
	}
	return { in: where ?? null, paragraph: number, start, to: number, end: start + text.length };
}

/** The number of the first body paragraph that starts on `page`; throws when none does. */
export function firstOnPage(tool: Press, page: number): number {
	const found = paragraphsIn(tool).findIndex((paragraph) => paragraph.page === page);
	if (found < 0) throw new Error(`No paragraph starts on page ${page}`);
	return found + 1;
}

// Objects

function everyObject(objects: readonly PressObject[]): PressObject[] {
	return objects.flatMap((object) => [object, ...everyObject(object.children)]);
}

/** The object with a name, in a group or canvas or not, of the state or a saved file; throws when there is none. */
export function objectNamed<From extends Source>(source: From, name: string) {
	const objects: readonly (PressObject | DocxObject)[] =
		"state" in source ? everyObject(source.state().objects) : allObjects(source.objects);
	const found = objects.find((object) => object.name === name);
	if (found === undefined) {
		throw new Error(
			`There is no object named ${name}; there are ${objects.map((object) => object.name).join(", ")}`,
		);
	}
	return found as From extends Docx ? DocxObject : PressObject;
}

/** The names of the objects, those inside groups and canvases left out: in line in the order of the text, then floating from back to front. */
export function objectNames(tool: Press): string[] {
	return tool.state().objects.map((object) => object.name);
}

// Commands

/** `in` as an argument: left out for the body. */
const within = (where: PressIn | null | undefined) =>
	where === null || where === undefined ? {} : { in: where };

/** Puts the cursor in a paragraph, at its start unless an offset is given, as a click does. */
export async function place(
	tool: Press,
	paragraph: number,
	offset = 0,
	where?: PressIn | null,
): Promise<void> {
	await tool.run("text.place", { paragraph, offset, ...within(where) });
}

/** Puts the cursor at the end of a paragraph. */
export async function placeAtEnd(
	tool: Press,
	paragraph: number,
	where?: PressIn | null,
): Promise<void> {
	await place(tool, paragraph, textAt(tool, paragraph, where).length, where);
}

/** Selects text as text.select does: a paragraph from start to end, on to paragraph `to` when given. */
export async function select(
	tool: Press,
	range: Partial<PressRange> & { readonly paragraph: number },
): Promise<void> {
	const { in: where, ...args } = range;
	await tool.run("text.select", { ...args, ...within(where) });
}

/** Selects the first `text` of a paragraph, as the spec's "with quick selected" means, and returns its range. */
export async function selectText(
	tool: Press,
	paragraph: number,
	text: string,
	where?: PressIn | null,
): Promise<PressRange> {
	const range = rangeAt(tool, paragraph, text, where);
	await select(tool, range);
	return range;
}

/** Selects the objects named, as clicks on them do. */
export async function selectObjects(tool: Press, ...names: string[]): Promise<void> {
	await tool.run("object.select", { objects: names });
}

// Expectations

/** Expects the cursor at an offset of a paragraph with nothing selected. */
export function expectCursor(
	tool: Press,
	paragraph: number,
	offset: number,
	where?: PressIn | null,
): void {
	const { selection } = tool.state();
	const cursor: PressPlace = { in: where ?? null, paragraph, offset };
	const range: PressRange = { in: cursor.in, paragraph, start: offset, to: paragraph, end: offset };
	expect(selection.cursor, "the cursor").toEqual(cursor);
	expect(selection.ranges, "the selected text").toEqual([range]);
	expect([...selection.objects, ...selection.cells], "what else is selected").toEqual([]);
}

/** Expects exactly these ranges of text to be selected, each as text.select takes it, `to` being `paragraph` and `in` the body when left out. */
export function expectSelected(
	tool: Press,
	...ranges: readonly {
		readonly paragraph: number;
		readonly start: number;
		readonly to?: number;
		readonly end: number;
		readonly in?: PressIn | null;
	}[]
): void {
	const full = ranges.map((range): PressRange => ({ in: null, to: range.paragraph, ...range }));
	expect(tool.state().selection.ranges, "the selected text").toEqual(full);
}

interface Frame {
	readonly left: number | null;
	readonly top: number | null;
	readonly width: number;
	readonly height: number;
}

/** Expects the sides of a frame that `expected` gives, of the state's object or a saved one, within `tolerance`, 0.1 pt unless given. */
export function expectFrame(
	actual: Frame,
	expected: Partial<Frame>,
	tolerance: number = TOLERANCE.length,
): void {
	for (const side of ["left", "top", "width", "height"] as const) {
		const value = expected[side];
		if (value === undefined || value === null) continue;
		expectNear(actual[side] ?? undefined, value, tolerance, side);
	}
}
