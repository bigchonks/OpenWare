import { idOf } from "./copy-objects.ts";
import { GONE, matchingPlaces } from "./matching-places.ts";
import { everyObject } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import type { ObjectSelection, Place, SlideSelection, TextSelection } from "./place.ts";
import { type DrawnSlide, readPresentation } from "./presentation.ts";
import type { CellPosition, CellSelection, DrawnTable } from "./table.ts";
import { cellAt } from "./table-cells.ts";
import { plainText } from "./text.ts";

/** Something as it was and as it is now. */
interface Change<Value> {
	readonly before: Value;
	readonly after: Value;
}

const NO_OBJECTS: ObjectSelection = { names: new Set(), text: null };

/** The cell that a table is edited in until one is chosen. */
const FIRST_CELL: CellPosition = { row: 1, column: 1 };

/** The selected text as it is in a changed text, whose characters are at `places` now. The cursor stays after the character before it. */
function textAt(selection: TextSelection, places: readonly number[]): TextSelection {
	const { start, end } = selection;
	const isLeft = (place: number) => place !== GONE;
	const last = places.slice(0, end).findLast(isLeft);
	const first = places.slice(start, end).find(isLeft);
	const to = last === undefined ? 0 : last + 1;
	// With nothing before it, the cursor stays before the first character.
	const cursor = end === 0 ? Math.max(0, places[0] ?? 0) : to;
	return { ...selection, start: first ?? cursor, end: cursor };
}

function textIn(selection: TextSelection, { before, after }: Change<string>): TextSelection {
	if (before === after) return selection;
	return textAt(selection, matchingPlaces(before.split(""), after.split("")));
}

/** The position, from 1, of a line of a table that others may have changed, by the lines around it. */
function positionIn(position: number, { before, after }: Change<readonly string[]>): number {
	const places = matchingPlaces(before, after);
	const index = position - 1;
	const isLeft = (place: number) => place !== GONE;
	const near = places.slice(0, position).findLastIndex(isLeft);
	const nearest = near === -1 ? places.findIndex(isLeft) : near;
	const moved = nearest === -1 ? 0 : (places[nearest] ?? 0) - nearest;
	return Math.max(1, Math.min(index + moved + 1, after.length));
}

/** What the rows of a table read, or with `isAcross` its columns. */
function readings({ cells, columns }: DrawnTable, isAcross: boolean): string[] {
	const rows = cells.map((row) => row.map(({ text }) => plainText(text)));
	const lines = isAcross ? columns.map((_, index) => rows.map((row) => row[index])) : rows;
	return lines.map((line) => JSON.stringify(line));
}

/** The place in a changed table of a cell. */
function cellIn({ row, column }: CellPosition, { before, after }: Change<DrawnTable>) {
	const linesIn = (isAcross: boolean) => ({
		before: readings(before, isAcross),
		after: readings(after, isAcross),
	});
	return { row: positionIn(row, linesIn(false)), column: positionIn(column, linesIn(true)) };
}

/** The place in a changed table where it is edited. */
function cellsIn({ cursor, to }: CellSelection, table: Change<DrawnTable>): CellSelection {
	return { cursor: cellIn(cursor, table), to: to && cellIn(to, table) };
}

/** What is edited of a table now, or no text where it has no cell left there. */
function tableTextIn(
	{ names, text, cells = { cursor: FIRST_CELL } }: ObjectSelection,
	table: Change<DrawnTable>,
): ObjectSelection {
	const now = cellsIn(cells, table);
	const [before, after] = [cellAt(table.before, cells.cursor), cellAt(table.after, now.cursor)];
	if (text === null || before === undefined || after === undefined) return { names, text: null };
	const change = { before: plainText(before.text), after: plainText(after.text) };
	return { names, text: textIn(text, change), cells: now };
}

/** What is edited of an object now, or no text where it holds none any more. */
function editedIn(
	selection: ObjectSelection,
	{ before, after }: Change<DrawnObject>,
): ObjectSelection {
	const { names, text } = selection;
	if (before.table && after.table)
		return tableTextIn(selection, { before: before.table, after: after.table });
	if (text === null || after.text === null) return { names, text: null };
	const change = { before: plainText(before.text), after: plainText(after.text) };
	return { names, text: textIn(text, change) };
}

/** The object that is the same as another one of the slide before, whose name others may have changed or taken. */
function sameObject(object: DrawnObject, objects: readonly DrawnObject[]): DrawnObject | undefined {
	const alike = objects.filter((each) => idOf(each) === idOf(object));
	return alike.find(({ name }) => name === object.name) ?? alike[0];
}

/** What is selected on a slide that others changed. */
function objectsIn(selection: ObjectSelection, slide: Change<DrawnSlide>): ObjectSelection {
	if (slide.before.objects === slide.after.objects) return selection;
	const now = everyObject(slide.after.objects);
	const kept = everyObject(slide.before.objects)
		.filter(({ name }) => selection.names.has(name))
		.flatMap((before) => {
			const after = sameObject(before, now);
			return after === undefined ? [] : [{ before, after }];
		});
	const names = new Set(kept.map(({ after }) => after.name));
	const [edited] = kept;
	if (selection.text === null || edited === undefined) return { names, text: null };
	return editedIn({ ...selection, names }, edited);
}

/** The slide to show in place of one that is gone: the one after it, or else before it. */
function nearestSlide(
	path: string | null,
	{ before, after }: Change<readonly DrawnSlide[]>,
): string | null {
	const left = new Set(after.map((slide) => slide.path));
	const place = before.findIndex((slide) => slide.path === path);
	const isLeft = (slide: DrawnSlide) => left.has(slide.path);
	const next = before.slice(Math.max(0, place)).find(isLeft) ?? before.findLast(isLeft);
	return (next ?? after[0])?.path ?? null;
}

/** The selected slides among those that are left. */
function slidesIn(
	{ selected, current, anchor }: SlideSelection,
	slides: Change<readonly DrawnSlide[]>,
): SlideSelection {
	const left = new Set(slides.after.map(({ path }) => path));
	const now = current !== null && left.has(current) ? current : nearestSlide(current, slides);
	const kept = [...selected].filter((path) => left.has(path));
	return {
		selected: new Set(now === null || kept.includes(now) ? kept : [...kept, now]),
		current: now,
		anchor: anchor !== null && left.has(anchor) ? anchor : now,
	};
}

/**
 * What was selected in the presentation `from` as it is in `to`, which others changed: the same
 * slides and objects, and the text cursor beside the same characters. Nothing on the slide is
 * selected where the current one is gone.
 */
export function placeIn(place: Place, from: OfficePackage, to: OfficePackage): Place {
	if (from === to) return place;
	const presentations = { before: readPresentation(from), after: readPresentation(to) };
	const all = { before: presentations.before.slides, after: presentations.after.slides };
	const slides = slidesIn(place.slides, all);
	const isCurrent = ({ path }: DrawnSlide) => path === place.slides.current;
	const [before, after] = [all.before.find(isCurrent), all.after.find(isCurrent)];
	if (before === undefined || after === undefined)
		return { ...place, slides, objects: NO_OBJECTS, notes: null, pane: "slides" };
	const notes = { before: before.notes, after: after.notes };
	return {
		...place,
		slides,
		objects: objectsIn(place.objects, { before, after }),
		notes: place.notes && textIn(place.notes, notes),
	};
}
