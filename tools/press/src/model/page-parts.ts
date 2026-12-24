import type { PlacedCell, PlacedLine } from "./layout.ts";
import type { Story, TableBlock } from "./stories.ts";

/** A cell where it stands on a page, with the lines of its own text there. */
interface FilledCell {
	readonly cell: PlacedCell;
	readonly lines: readonly PlacedLine[];
}

interface FilledTable {
	readonly table: TableBlock;
	readonly cells: readonly FilledCell[];
}

/** A line outside tables, or a table. */
type PagePart =
	| { readonly line: PlacedLine; readonly table?: undefined }
	| { readonly table: FilledTable; readonly line?: undefined };

function storyOf({ table, row, column }: PlacedCell): Story | undefined {
	return table.rows[row - 1]?.cells[column - 1]?.story;
}

/** What stands on a page or in an object in the order of its text, each table with the lines in its cells. */
export function pageParts(placed: {
	readonly lines: readonly PlacedLine[];
	readonly cells: readonly PlacedCell[];
}): PagePart[] {
	const byStory = Map.groupBy(placed.lines, ({ box }) => box.block.story);
	const byTable = Map.groupBy(placed.cells, ({ table }) => table);
	const tableOf = new Map(placed.cells.map((cell) => [storyOf(cell), cell.table]));
	const linesIn = (story: Story | undefined) => (story && byStory.get(story)) ?? [];
	/** Takes a table with its cells the first time it is met. */
	const takeTable = (table: TableBlock): PagePart[] => {
		const cells = byTable.get(table);
		if (!byTable.delete(table) || cells === undefined) return [];
		const filled = cells.map((cell) => ({ cell, lines: linesIn(storyOf(cell)) }));
		return [{ table: { table, cells: filled } }];
	};
	const inOrder = placed.lines.flatMap((line): PagePart[] => {
		const table = tableOf.get(line.box.block.story);
		return table === undefined ? [{ line }] : takeTable(table);
	});
	const withoutLines = [...byTable.keys()].flatMap(takeTable);
	return [...inOrder, ...withoutLines];
}
