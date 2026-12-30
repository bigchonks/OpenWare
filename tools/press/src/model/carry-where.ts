import type { PressCellIn, PressIn } from "@openware/tool-sdk/headless";
import { alignItems } from "./aligned-items.ts";
import type { Drawing } from "./drawing.ts";
import { headerIn, headerPlace } from "./header-place.ts";
import { withInside } from "./new-object.ts";
import type { OpenDocument } from "./open-document.ts";
import { isCell, sameWhere, storyAt, type Where } from "./places.ts";
import type { Story } from "./stories.ts";
import { textInside, type XmlElement } from "./xml.ts";

interface Holder {
	readonly element: XmlElement;
}

/** Where one of a list of tables, rows or cells is once the document changed, from 0, or undefined where it is gone. */
function carriedIndex(
	before: readonly Holder[],
	after: readonly Holder[],
	index: number,
): number | undefined {
	const { same, gaps } = alignItems(before, after, (one, other) => one.element === other.element);
	const gap = gaps.find(({ from, to }) => from <= index && index < to);
	if (gap === undefined) return same.get(index);
	const { from, to, otherFrom, otherTo } = gap;
	const now = after.slice(otherFrom, otherTo);
	if (now.length === to - from) return otherFrom + index - from;
	const text = textInside(before[index]?.element);
	const alike = now.findIndex(({ element }) => textInside(element) === text);
	return alike < 0 ? undefined : otherFrom + alike;
}

/** One of a list of tables, rows or cells, told by its number from 1, before the document changed and after that, or undefined where it is gone. */
function carriedItem<Item extends Holder>(
	before: readonly Item[],
	after: readonly Item[],
	number: number,
): { readonly old: Item; readonly now: Item; readonly number: number } | undefined {
	const index = carriedIndex(before, after, number - 1) ?? -1;
	const [old, now] = [before[number - 1], after[index]];
	return old === undefined || now === undefined ? undefined : { old, now, number: index + 1 };
}

/** Where a cell of a table is once the document changed. */
function carriedCell(
	before: OpenDocument,
	after: OpenDocument,
	cell: PressCellIn,
): PressCellIn | undefined {
	const around = carryWhere(before, after, cell.in ?? null);
	if (around === undefined) return undefined;
	const { tables } = storyAt(before, cell.in ?? null);
	const table = carriedItem(tables, storyAt(after, around).tables, cell.table);
	const row = table && carriedItem(table.old.rows, table.now.rows, cell.row);
	const column = row && carriedItem(row.old.cells, row.now.cells, cell.column);
	if (table === undefined || row === undefined || column === undefined) return undefined;
	const inside = { table: table.number, row: row.number, column: column.number };
	return around === null ? inside : { ...inside, in: around };
}

function objectsOf({ drawings }: OpenDocument): Drawing[] {
	return drawings.flatMap(({ drawing }) => withInside(drawing));
}

/** What an object is called once the document changed, which tells it by its id, or undefined where it is gone. */
export function carryName(
	before: OpenDocument,
	after: OpenDocument,
	name: string,
): string | undefined {
	const idIn = ({ names }: Drawing) => names?.attributes.id;
	const objects = objectsOf(before);
	const object = objects.find((each) => each.name === name);
	const id = object && idIn(object);
	const now = objectsOf(after);
	const named = now.find((each) => each.name === name);
	// Some files give all their objects the same id, which then tells nothing.
	const isOwnId = id !== undefined && objects.filter((each) => idIn(each) === id).length === 1;
	if (!isOwnId || (named !== undefined && idIn(named) === id)) return named?.name;
	return now.find((each) => idIn(each) === id)?.name;
}

/** Where a header or footer is once the document changed: in the same section, or in the first that has its part now. */
function carriedHeader(
	before: OpenDocument,
	after: OpenDocument,
	where: PressIn,
): Where | undefined {
	const place = headerPlace(where);
	if (place === undefined) return undefined;
	const { side, kind, section } = place;
	const partIn = ({ sections }: OpenDocument, at: number) => sections[at]?.shown[side][kind]?.part;
	const part = partIn(before, section - 1);
	if (partIn(after, section - 1) === part) return where;
	const at = after.sections.findIndex((_, index) => partIn(after, index) === part);
	if (at >= 0) return headerIn({ ...place, section: at + 1 });
	return partIn(after, section - 1) === undefined ? undefined : where;
}

/** The w:id of the note or comment that a text is. */
function idOf({ trail }: Story): string | undefined {
	return trail.at(-1)?.attributes["w:id"];
}

/** Where the text of a note or comment is once the document changed. */
function carriedRemark(
	before: OpenDocument,
	after: OpenDocument,
	where: PressIn,
): Where | undefined {
	const old = before.stories.find((story) => sameWhere(story.where, where));
	if (old === undefined) return undefined;
	return after.stories.find(({ part, ...story }) => {
		return part === old.part && idOf({ part, ...story }) === idOf(old);
	})?.where;
}

/** Which text one is once the document changed, or undefined where it is gone. */
export function carryWhere(
	before: OpenDocument,
	after: OpenDocument,
	where: Where,
): Where | undefined {
	if (where === null) return null;
	if (isCell(where)) return carriedCell(before, after, where);
	if ("object" in where) {
		const object = carryName(before, after, where.object);
		return object === undefined ? undefined : { object };
	}
	if ("header" in where || "footer" in where) return carriedHeader(before, after, where);
	return carriedRemark(before, after, where);
}
