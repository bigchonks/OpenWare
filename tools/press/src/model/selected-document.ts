import type { PressCellIn, PressRange } from "@openware/tool-sdk/headless";
import { holdsObject } from "./drawing.ts";
import { splitSpans } from "./edit-inline.ts";
import { readElements, readInline } from "./inline.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart, withRelationshipsOf } from "./package.ts";
import { paragraphWith, propertiesIn, withSectionOf } from "./paragraph-parts.ts";
import { blocksBetween, lengthOf, paragraphIn, storyAt, tableAround } from "./places.ts";
import { sectionsTouched } from "./selected-sections.ts";
import {
	type CellSelection,
	isEmpty,
	rangesOf,
	type Selection,
	type TextSelection,
} from "./selection.ts";
import {
	type ParagraphBlock,
	paragraphsWithin,
	type Story,
	type TableBlock,
	type TableCell,
	type TableRow,
	withBlocks,
} from "./stories.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** What is selected, as it stands in a body of its own. */
interface Extract {
	/** The text it is taken from. */
	readonly story: Story;
	readonly blocks: readonly XmlElement[];
}

const REFERENCES = new Set(["w:headerReference", "w:footerReference"]);
/** The starts of sections that may leave a page empty before them. */
const PARITY_STARTS = new Set(["evenPage", "oddPage"]);

/** A section's setup without headers and footers, and without a page left empty before it. */
function plainSection(setup: XmlElement): XmlElement {
	const children = childElements(setup).filter(({ name, attributes }) => {
		const isParity = name === "w:type" && PARITY_STARTS.has(attributes["w:val"] ?? "");
		return !REFERENCES.has(name) && !isParity;
	});
	return withChildren(setup, children);
}

/** A paragraph with its characters from one offset to another, and the end of its section without headers. */
function paragraphPart({ element: whole }: ParagraphBlock, from: number, to: number): XmlElement {
	const { spans } = readInline(whole);
	const [before] = splitSpans(spans, to);
	const [, content] = splitSpans(readElements(before).spans, from);
	const properties = propertiesIn(whole);
	const setup = findChild(properties, "w:sectPr");
	const plain =
		setup === undefined
			? properties
			: withSectionOf(properties, element("w:pPr", {}, [plainSection(setup)]));
	return paragraphWith(whole.attributes, plain, content);
}

function extractText(document: OpenDocument, range: PressRange): Extract {
	const story = storyAt(document, range.in);
	const [first, last] = [paragraphIn(story, range.paragraph), paragraphIn(story, range.to)];
	const between = blocksBetween(story, range);
	// A selection that ends before the first character of a paragraph holds only the mark before it.
	const selected = range.end === 0 && first !== last ? between.slice(0, -1) : between;
	const blocks = selected.map((block) => {
		if (block.kind === "table") return block.element;
		const to = block === last ? range.end : lengthOf(block);
		return paragraphPart(block, block === first ? range.start : 0, to);
	});
	return { story, blocks };
}

/** The columns of a table's grid that some of its cells stand in, and each row with those cells alone. */
class CellExtract {
	readonly columns = new Set<number>();
	/** The columns that the kept cells of the row before start in. */
	private above: ReadonlySet<number> = new Set();
	private readonly chosen: ReadonlySet<string>;

	constructor(cells: readonly PressCellIn[]) {
		this.chosen = new Set(cells.map(({ row, column }) => `${row} ${column}`));
	}

	/** A row with its chosen cells and those that go on a chosen one above, or none without any. */
	row({ element: row, cells }: TableRow, number: number): XmlElement[] {
		const starts = cells.map((_, at) =>
			cells.slice(0, at).reduce((column, { span }) => column + span, 0),
		);
		const isKept = ({ continues }: TableCell, at: number) => {
			const goesOn = continues && this.above.has(starts[at] ?? 0);
			return goesOn || this.chosen.has(`${number} ${at + 1}`);
		};
		const kept = [...cells.keys()].filter((at) => cells[at] && isKept(cells[at], at));
		for (const at of kept) this.take(starts[at] ?? 0, cells[at]?.span ?? 1);
		this.above = new Set(kept.map((at) => starts[at] ?? 0));
		const left = cells.filter((_, at) => !kept.includes(at));
		if (kept.length === 0) return [];
		return [withBlocks(row, new Map(left.map(({ element: cell }) => [cell, []])))];
	}

	private take(start: number, span: number): void {
		for (let column = start; column < start + span; column += 1) this.columns.add(column);
	}
}

function tableWith({ element: table, rows }: TableBlock, cells: readonly PressCellIn[]) {
	const extract = new CellExtract(cells);
	const changes = new Map(rows.map((row, at) => [row.element, extract.row(row, at + 1)] as const));
	const cut = withBlocks(table, changes);
	const children = childElements(cut).map((child) => {
		if (child.name !== "w:tblGrid") return child;
		const columns = childrenNamed(child, "w:gridCol").filter((_, at) => extract.columns.has(at));
		return withChildren(child, columns);
	});
	return withChildren(cut, children);
}

function extractCells(document: OpenDocument, { cells, head }: CellSelection): Extract {
	const table = tableAround(document, head);
	return { story: table.story, blocks: [tableWith(table, cells), element("w:p")] };
}

/** The objects with some names, each in a paragraph formatted as the one it is anchored in. */
function extractObjects({ drawings }: OpenDocument, names: readonly string[]): Extract[] {
	return drawings
		.filter(({ drawing }) => names.some((name) => holdsObject(drawing, name)))
		.map(({ element: drawing, paragraph }) => {
			const run = element("w:r", {}, [drawing]);
			const own = paragraphPart(paragraph, 0, 0);
			const block = paragraphWith(own.attributes, propertiesIn(own), [run]);
			return { story: paragraph.story, blocks: [block] };
		});
}

function extractsOf(document: OpenDocument, selected: Selection): Extract[] {
	if (selected.kind === "objects") return extractObjects(document, selected.names);
	if (selected.kind === "cells") return [extractCells(document, selected)];
	return isEmpty(selected) ? [] : extractRanges(document, selected);
}

/** The ranges of selected text that are in the same part of the file as the first one, whose relationships the copy takes. */
function extractRanges(document: OpenDocument, selected: TextSelection): Extract[] {
	const extracts = rangesOf(selected).map((range) => extractText(document, range));
	return extracts.filter(({ story }) => story.part === extracts[0]?.story.part);
}

/** The package with some blocks as all of its body, on pages set up as a section's. */
function packageWith(
	{ pack, main }: OpenDocument,
	{ story, blocks }: Extract,
	setup: XmlElement | undefined,
): OfficePackage {
	const root = readPart(pack, main);
	const ending = setup === undefined ? [] : [plainSection(setup)];
	const body = element("w:body", {}, [...blocks, ...ending]);
	const others = childElements(root).filter(({ name }) => name !== "w:body");
	const related = story.part === main ? pack : withRelationshipsOf(pack, main, story.part);
	return withPart(related, main, withChildren(root, [...others, body]));
}

/** The paragraphs of the body before a text that is selected in it, whose lists that text goes on with. */
function paragraphsBefore({ body }: OpenDocument, selected: Selection): ParagraphBlock[] {
	if (selected.kind !== "text") return [];
	const [range] = rangesOf(selected);
	if (range === undefined || range.in !== null) return [];
	const first = paragraphIn(body, range.paragraph);
	const all = paragraphsWithin(body);
	return all.slice(0, all.indexOf(first));
}

/** What is selected in a document as a document of its own, without headers and footers, or undefined where nothing is. */
export function selectedDocument(
	document: OpenDocument,
	selected: Selection,
): OpenDocument | undefined {
	const extracts = extractsOf(document, selected);
	const [first] = extracts;
	if (first === undefined) return undefined;
	const blocks = extracts.flatMap((each) => each.blocks);
	const section = sectionsTouched(document, selected).at(-1) ?? document.sections.at(-1);
	const pack = packageWith(document, { story: first.story, blocks }, section?.element);
	return { ...openDocument(pack), before: paragraphsBefore(document, selected) };
}
