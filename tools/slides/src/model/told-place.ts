import type { JsonValue } from "@openware/tool-sdk";
import type { Place, TextRange } from "./place.ts";

/** Where a person is in the presentation, as the copies of Slides that have it open tell each other. */
export type ToldPlace = {
	/** The path of their current slide's part. */
	readonly slide: string;
	/** The names of the selected objects, or of the one whose text is edited. */
	readonly objects: string[];
	/** The selected text of that object, where the text cursor is at the end. */
	readonly text?: { readonly start: number; readonly end: number; readonly isBackward: boolean };
	/** The cell of the table that is edited. */
	readonly cell?: { readonly row: number; readonly column: number };
};

type Entries = Readonly<Record<string, unknown>>;

function entriesOf(value: unknown): Entries {
	return typeof value === "object" && value !== null ? { ...value } : {};
}

function isCount(value: unknown): value is number {
	return Number.isSafeInteger(value) && Number(value) >= 0;
}

function readText(value: unknown): (TextRange & { readonly isBackward: boolean }) | null {
	const { start, end, isBackward } = entriesOf(value);
	if (!isCount(start) || !isCount(end) || end < start) return null;
	return { start, end, isBackward: isBackward === true };
}

function readCell(value: unknown) {
	const { row, column } = entriesOf(value);
	return isCount(row) && isCount(column) ? { cursor: { row, column } } : undefined;
}

/** The place that another person's copy of Slides told of, or undefined when that is none. */
export function readPlace(told: JsonValue): Place | undefined {
	const { slide, objects, text, cell } = entriesOf(told);
	if (typeof slide !== "string") return undefined;
	const names = Array.isArray(objects) ? objects.filter((name) => typeof name === "string") : [];
	return {
		slides: { selected: new Set([slide]), current: slide, anchor: slide },
		objects: { names: new Set(names), text: readText(text), cells: readCell(cell) },
		notes: null,
		pane: "slides",
		view: "normal",
		ungrouped: [],
	};
}

/** What tells the other copies of Slides of a place, or null for one on a master, which is nobody's slide. */
export function toldPlace({ slides, objects, view }: Place): ToldPlace | null {
	const { names, text, cells } = objects;
	if (slides.current === null || view === "slide-master") return null;
	return {
		slide: slides.current,
		objects: [...names],
		...(text && {
			text: { start: text.start, end: text.end, isBackward: text.isBackward ?? false },
		}),
		...(text && cells && { cell: { row: cells.cursor.row, column: cells.cursor.column } }),
	};
}
