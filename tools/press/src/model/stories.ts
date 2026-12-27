import type { PressColour, PressIn } from "@openware/tool-sdk/headless";
import { tableOptions } from "./table-options.ts";
import type { CellStyle } from "./table-style-parts.ts";
import { childElements, findChild, numberAttribute, withChildren, type XmlElement } from "./xml.ts";

/** A text of the document: its body, a cell, a header, a footer or an object's text. */
export interface Story {
	/** Which text it is, or null for the body. */
	readonly where: PressIn | null;
	/** The path of the part that holds it. */
	readonly part: string;
	/** The elements from the part's root down to the one that holds the text. */
	readonly trail: readonly XmlElement[];
	/** The style of the table it is a cell of, and where in that it is. */
	readonly tableStyle: CellStyle | undefined;
	/** The colour of its automatic text, or undefined for black. */
	readonly automatic: PressColour | undefined;
	/** The name of the style of a header or footer that the file has none of yet, whose part is "". */
	readonly blankStyle?: string;
	readonly blocks: readonly Block[];
	/** Its paragraphs without those of its tables. */
	readonly paragraphs: readonly ParagraphBlock[];
	readonly tables: readonly TableBlock[];
}

export interface ParagraphBlock {
	readonly kind: "paragraph";
	readonly element: XmlElement;
	readonly story: Story;
	/** Its number in its story, from 1. */
	readonly number: number;
}

export interface TableBlock {
	readonly kind: "table";
	readonly element: XmlElement;
	readonly story: Story;
	readonly number: number;
	readonly rows: readonly TableRow[];
}

export interface TableRow {
	readonly element: XmlElement;
	readonly cells: readonly TableCell[];
}

export interface TableCell {
	readonly element: XmlElement;
	/** How many columns it spans. */
	readonly span: number;
	/** Whether it goes on the cell above it, whose text is that one's. */
	readonly continues: boolean;
	readonly story: Story;
}

export type Block = ParagraphBlock | TableBlock;

type StorySource = Pick<
	Story,
	"where" | "part" | "trail" | "tableStyle" | "automatic" | "blankStyle"
>;

/** The elements whose blocks count as those of the text around them. */
const HOLDERS = new Set([
	"w:sdt",
	"w:sdtContent",
	"w:customXml",
	"w:ins",
	"w:moveTo",
	"mc:AlternateContent",
	"mc:Choice",
]);

interface Found {
	readonly element: XmlElement;
	/** The elements between the one searched and this one. */
	readonly within: readonly XmlElement[];
}

/** The elements named `names` that an element holds, itself or in the elements that hold blocks. */
function blocksInside(
	parent: XmlElement,
	names: readonly string[],
	within: readonly XmlElement[] = [],
): Found[] {
	return childElements(parent).flatMap((element) => {
		if (names.includes(element.name)) return [{ element, within }];
		if (!HOLDERS.has(element.name)) return [];
		return blocksInside(element, names, [...within, element]);
	});
}

/** The element that holds a story's blocks. */
function storyElement({ trail }: Pick<Story, "trail">): XmlElement {
	const last = trail.at(-1);
	if (last === undefined) throw new Error("A text has no element");
	return last;
}

/** How many columns a cell spans, as its w:tcPr tells. */
function spanOf(cell: XmlElement): number {
	const written = findChild(cell, "w:tcPr/w:gridSpan")?.attributes["w:val"] ?? "1";
	return Math.min(63, Math.max(1, Number.parseInt(written, 10) || 1));
}

/** A row as it is found, its cells with the columns of the grid that they cover. */
interface FoundRow extends Found {
	readonly cells: readonly (Found & Pick<CellStyle, "left" | "right">)[];
	/** The column after its last cell. */
	readonly end: number;
}

function findRow(row: Found): FoundRow {
	let end = numberAttribute(findChild(row.element, "w:trPr/w:gridBefore"), "w:val", 0);
	const cells = blocksInside(row.element, ["w:tc"]).map((cell) => {
		const left = end;
		end += spanOf(cell.element);
		return { ...cell, left, right: end - 1 };
	});
	return { ...row, cells, end };
}

function readCell(
	{ element, within }: Found,
	table: TableBlock,
	place: { row: number; column: number; style: CellStyle },
): TableCell {
	const { story, number } = table;
	const { style, row, column } = place;
	const merge = findChild(element, "w:tcPr/w:vMerge");
	const inside = { table: number, row, column };
	return {
		element,
		span: spanOf(element),
		continues: merge !== undefined && merge.attributes["w:val"] !== "restart",
		story: readStory({
			...story,
			where: story.where === null ? inside : { ...inside, in: story.where },
			trail: [...story.trail, ...within, element],
			tableStyle: style,
		}),
	};
}

function readRows(table: TableBlock, within: readonly XmlElement[]): TableRow[] {
	const rows = blocksInside(table.element, ["w:tr"]).map(findRow);
	const shared = {
		id: findChild(table.element, "w:tblPr/w:tblStyle")?.attributes["w:val"],
		options: tableOptions(table.element),
		rows: rows.length,
		columns: Math.max(0, ...rows.map(({ end }) => end)),
	};
	return rows.map((row, index) => {
		const outside = [...within, table.element, ...row.within, row.element];
		const cells = row.cells.map(({ left, right, ...cell }, at) =>
			readCell({ element: cell.element, within: [...outside, ...cell.within] }, table, {
				row: index + 1,
				column: at + 1,
				style: { ...shared, row: index, left, right },
			}),
		);
		return { element: row.element, cells };
	});
}

/** Reads the paragraphs and tables of a text. */
export function readStory(source: StorySource): Story {
	const blocks: Block[] = [];
	const paragraphs: ParagraphBlock[] = [];
	const tables: TableBlock[] = [];
	const story = { ...source, blocks, paragraphs, tables };
	for (const { element, within } of blocksInside(storyElement(source), ["w:p", "w:tbl"])) {
		if (element.name === "w:p") {
			const number = paragraphs.length + 1;
			const paragraph: ParagraphBlock = { kind: "paragraph", element, story, number };
			paragraphs.push(paragraph);
			blocks.push(paragraph);
		} else {
			const rows: TableRow[] = [];
			const table: TableBlock = { kind: "table", element, story, number: tables.length + 1, rows };
			rows.push(...readRows(table, within));
			tables.push(table);
			blocks.push(table);
		}
	}
	return story;
}

/** The paragraphs of a text with those of the cells of its tables, in order. */
export function paragraphsWithin(story: Story): ParagraphBlock[] {
	return story.blocks.flatMap((block) => {
		if (block.kind === "paragraph") return [block];
		return block.rows.flatMap((row) =>
			row.cells.flatMap((cell) => (cell.continues ? [] : paragraphsWithin(cell.story))),
		);
	});
}

/** An element with others in place of some of its blocks, rows or cells, without the holders that leaves empty. */
export function withBlocks(
	parent: XmlElement,
	changes: ReadonlyMap<XmlElement, readonly XmlElement[]>,
): XmlElement {
	const children = childElements(parent).flatMap((child) => {
		const changed = changes.get(child);
		if (changed !== undefined) return changed;
		if (!HOLDERS.has(child.name)) return [child];
		const inside = withBlocks(child, changes);
		const holdsNone = blocksInside(inside, ["w:p", "w:tbl", "w:tr", "w:tc"]).length === 0;
		return inside === child || !holdsNone ? [inside] : [];
	});
	const before = childElements(parent);
	const same =
		children.length === before.length && children.every((child, index) => child === before[index]);
	return same ? parent : withChildren(parent, children);
}

/** The root of a story's part once some of the story's blocks are replaced. */
export function replaceBlocks(
	story: Story,
	changes: ReadonlyMap<XmlElement, readonly XmlElement[]>,
): XmlElement {
	let changed = withBlocks(storyElement(story), changes);
	for (let depth = story.trail.length - 2; depth >= 0; depth -= 1) {
		const parent = story.trail[depth];
		const before = story.trail[depth + 1];
		if (parent === undefined) break;
		const children = childElements(parent)
			.filter((child) => child.name !== "mc:Fallback")
			.map((child) => (child === before ? changed : child));
		changed = withChildren(parent, children);
	}
	return changed;
}
