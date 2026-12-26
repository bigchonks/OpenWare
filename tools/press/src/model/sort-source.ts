import { selection } from "./document.ts";
import { selectedParagraphs } from "./format-paragraphs.ts";
import { notePlace } from "./note-place.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphIn, storyAt, tableAround } from "./places.ts";
import { isEmpty, rangeOf, type TextSelection } from "./selection.ts";
import type { Block, ParagraphBlock, Story, TableBlock } from "./stories.ts";
import { cursorCell } from "./table-cells.ts";
import { areaOfCells, type GridArea } from "./table-grid.ts";

/** The paragraphs of a text that a command sorts. */
export interface TextSource {
	readonly kind: "text";
	readonly story: Story;
	readonly paragraphs: readonly ParagraphBlock[];
}

/** The rows of a table that a command sorts, from 0, the last one included. */
export interface RowsSource {
	readonly kind: "rows";
	readonly table: TableBlock;
	readonly top: number;
	readonly bottom: number;
	/** What the selected cells cover, or undefined while no cells are selected. */
	readonly selected: GridArea | undefined;
}

export type SortSource = TextSource | RowsSource;

/** The selected paragraphs, without the last one where the selection ends before its first character. */
function paragraphsOf(story: Story, selected: TextSelection): readonly ParagraphBlock[] {
	const { paragraph, to, end } = rangeOf(selected);
	const last = end === 0 && to > paragraph ? to - 1 : to;
	return story.paragraphs.slice(paragraph - 1, last);
}

/** The paragraphs around one that follow each other and pass a test. */
function stretchAround(
	{ blocks }: Story,
	paragraph: ParagraphBlock,
	belongs: (block: ParagraphBlock) => boolean,
): ParagraphBlock[] {
	const isOutside = (block: Block) => block.kind === "table" || !belongs(block);
	const at = blocks.indexOf(paragraph);
	const start = blocks.slice(0, at).findLastIndex(isOutside) + 1;
	const length = blocks.slice(at).findIndex(isOutside);
	const end = length < 0 ? blocks.length : at + length;
	return blocks.slice(start, end).filter((block) => block.kind === "paragraph");
}

/** What is sorted with nothing selected: the list that a paragraph is in, or else all up to the nearest table or the text's ends. */
function aroundCursor({ looks }: OpenDocument, paragraph: ParagraphBlock): ParagraphBlock[] {
	const listOf = (block: ParagraphBlock) => looks.paragraph(block).list?.list;
	const list = listOf(paragraph);
	const belongs = (block: ParagraphBlock) => list === undefined || listOf(block) === list;
	return stretchAround(paragraph.story, paragraph, belongs);
}

function textSource(document: OpenDocument): TextSource | undefined {
	const selected = selection();
	if (selected.kind !== "text") {
		const paragraphs = selectedParagraphs();
		const story = paragraphs[0]?.story;
		return story && { kind: "text", story, paragraphs };
	}
	const story = storyAt(document, selected.in);
	const paragraphs = isEmpty(selected)
		? aroundCursor(document, paragraphIn(story, selected.head.paragraph))
		: paragraphsOf(story, selected);
	return { kind: "text", story, paragraphs };
}

function rowsSource(document: OpenDocument): RowsSource | undefined {
	const where = cursorCell();
	if (where === undefined) return undefined;
	const table = tableAround(document, where);
	const selected = selection();
	const area = selected.kind === "cells" ? areaOfCells(table, selected.cells) : undefined;
	const { top, bottom } = area ?? { top: 0, bottom: table.rows.length - 1 };
	return { kind: "rows", table, top, bottom, selected: area };
}

/** What a command sorts: rows of the table with the cursor, or paragraphs. Undefined in a note and while an object floats. */
export function sortSource(document: OpenDocument): SortSource | undefined {
	const source = rowsSource(document) ?? textSource(document);
	if (source === undefined) return undefined;
	const { story } = source.kind === "rows" ? source.table : source;
	return notePlace(story.where) === undefined ? source : undefined;
}
