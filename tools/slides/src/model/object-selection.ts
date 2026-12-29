import { t } from "../text.ts";
import { cropMode } from "./crop-mode.ts";
import {
	currentPosition,
	currentSlide,
	objectSelection,
	selectOnSlide,
	type TextSelection,
} from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import { propertiesOf } from "./read-transform.ts";
import { isSelectingSeveral } from "./select-several.ts";
import type { CellSelection, DrawnCell, DrawnTable } from "./table.ts";
import { cellAt, cellObject, cellsInBlock, shownCells } from "./table-cells.ts";

/** A table being edited, and where. */
interface EditedTable {
	readonly object: DrawnObject;
	readonly table: DrawnTable;
	readonly cells: CellSelection;
}

/** Where the text cursor is in a table that was edited nowhere yet. */
const FIRST_CELL: CellSelection = { cursor: { row: 1, column: 1 } };

/** The objects and those of the groups among them, back to front, each group before what it holds. */
export function everyObject(objects: readonly DrawnObject[]): DrawnObject[] {
	return objects.flatMap((object) => [object, ...everyObject(object.children)]);
}

/** The object of the current slide named `name`, in a group or not. */
export function findObject(name: string): DrawnObject | undefined {
	return everyObject(currentSlide()?.objects ?? []).find((object) => object.name === name);
}

/** The object of the current slide named `name`, in a group or not. Throws when there is none. */
export function objectNamed(name: string): DrawnObject {
	const object = findObject(name);
	if (object !== undefined) return object;
	throw new Error(t("problem.no-object", { name, number: currentPosition() ?? 0 }));
}

/** The table of the current slide named `name`, or undefined when there is none. */
export function tableNamed(name: string): DrawnObject | undefined {
	const object = findObject(name);
	return object?.kind === "table" ? object : undefined;
}

/** The groups that hold the object of the current slide named `name`, from the innermost out. */
export function groupsAround(name: string): DrawnObject[] {
	const holds = (group: DrawnObject) =>
		everyObject(group.children).some((object) => object.name === name);
	return everyObject(currentSlide()?.objects ?? [])
		.filter(holds)
		.toReversed();
}

/** The selected objects of the current slide, back to front. */
export function selectedObjects(): DrawnObject[] {
	const { names } = objectSelection();
	if (names.size === 0) return [];
	return everyObject(currentSlide()?.objects ?? []).filter((object) => names.has(object.name));
}

/** The selected object, or undefined unless exactly one is. */
export function onlySelected(): DrawnObject | undefined {
	const [object, ...others] = selectedObjects();
	return others.length === 0 ? object : undefined;
}

/** The selected objects that are not inside another selected one, back to front. */
export function outermostSelected(): DrawnObject[] {
	const selected = selectedObjects();
	const names = new Set(selected.map(({ name }) => name));
	return selected.filter(({ name }) => !groupsAround(name).some((group) => names.has(group.name)));
}

/** The table that is being edited, or undefined while none is. */
export function editedTable(): EditedTable | undefined {
	const { text, cells = FIRST_CELL } = objectSelection();
	const object = text === null ? undefined : selectedObjects()[0];
	return object?.table ? { object, table: object.table, cells } : undefined;
}

/** The cell that holds the text cursor, or undefined while none does. */
export function editedCell(): DrawnCell | undefined {
	const edited = editedTable();
	return edited && cellAt(edited.table, edited.cells.cursor);
}

/** The selected cells of the table being edited, row by row; none while only the cursor is in a cell. */
export function selectedCells(): readonly DrawnCell[] {
	const edited = editedTable();
	return edited === undefined ? [] : cellsInBlock(edited.table, edited.cells);
}

/** Whether a tap on a cell of the table named adds cells to the selected ones, as Select Several is on while the table is edited. */
export function addsCells(name: string): boolean {
	return isSelectingSeveral() && editedTable()?.object.name === name;
}

/** The object whose text is being edited, or undefined while none is. Of a table, it is the cell that holds the text cursor. */
export function editedObject(): DrawnObject | undefined {
	if (objectSelection().text === null) return undefined;
	const [object] = selectedObjects();
	if (!object?.table) return object;
	const cell = editedCell();
	return cell && cellObject(object, cell);
}

/** The selected text of the object being edited, or null while none is. */
export function editedText(): TextSelection | null {
	return editedObject() === undefined ? null : objectSelection().text;
}

/** The characters that text commands act on in the text being edited, or null where they act on whole texts, as in selected cells. */
export function actedText(): TextSelection | null {
	return selectedCells().length > 0 ? null : editedText();
}

/** The parts of an object that hold its text: itself, or the cells of a table. */
export function textHolders(object: DrawnObject): DrawnObject[] {
	const { table, text } = object;
	if (table !== null) return shownCells(table).map((cell) => cellObject(object, cell));
	return text === null ? [] : [object];
}

/** What text commands act on: the selected cells, else the object or cell being edited, else those that hold text among the selected objects and in the selected groups. */
export function textObjects(): DrawnObject[] {
	const table = editedTable()?.object;
	const cells = selectedCells();
	if (table !== undefined && cells.length > 0) return cells.map((cell) => cellObject(table, cell));
	const edited = editedObject();
	if (edited !== undefined) return [edited];
	return [...new Set(everyObject(selectedObjects()))].flatMap(textHolders);
}

/** The selected objects of some kinds, and those in the selected groups. */
function selectedOfKinds(...kinds: readonly DrawnObject["kind"][]): DrawnObject[] {
	const objects = new Set(everyObject(selectedObjects()));
	return [...objects].filter(({ kind }) => kinds.includes(kind));
}

/** The shapes that shape commands act on, text boxes and placeholders among them: those selected and those in the selected groups. */
export function selectedShapes(): DrawnObject[] {
	return selectedOfKinds("shape", "text-box");
}

/** The selected pictures, without those inside a selected group. */
export function selectedPictures(): DrawnObject[] {
	return selectedObjects().filter(({ kind }) => kind === "picture");
}

/** Whether pictures are selected, and nothing else. */
export function isPictureSelection(): boolean {
	const count = selectedPictures().length;
	return count > 0 && count === selectedObjects().length;
}

/** The selected picture, or undefined unless it is all that is selected. */
export function onlyPicture(): DrawnObject | undefined {
	const object = onlySelected();
	return object?.kind === "picture" ? object : undefined;
}

/** The picture that is in crop mode, or undefined while none is. */
export function croppedPicture(): DrawnObject | undefined {
	return cropMode() ? onlyPicture() : undefined;
}

/** The selected tables, or the one being edited. */
export function selectedTables(): DrawnObject[] {
	return selectedObjects().filter(({ kind }) => kind === "table");
}

/** The table that is edited or selected alone, or undefined while there is none. */
export function onlyTable(): DrawnObject | undefined {
	const [table, ...others] = selectedTables();
	return others.length === 0 ? table : undefined;
}

/** The objects that outline commands act on: the shapes that shape commands do, lines and connectors, and pictures. */
export function outlinedObjects(): DrawnObject[] {
	return selectedOfKinds("shape", "text-box", "connector", "picture");
}

/** The selected objects that take effects such as shadows. Those in graphic frames, such as tables, have nowhere to keep them. */
export function effectObjects(): DrawnObject[] {
	return selectedObjects().filter(({ source }) => propertiesOf(source) !== undefined);
}

/** Selects the objects named, and no other. Text is no longer edited. */
export function selectObjects(names: Iterable<string>): void {
	selectOnSlide({ names: new Set(names), text: null });
}

/** Edits the text of the object named, with `text` selected. Of a table that is the text of the cell where `cells` puts the cursor: the one that has it, unless given. */
export function selectText(name: string, text: TextSelection, cells?: CellSelection): void {
	const edited = editedTable();
	const cursor = edited?.object.name === name ? edited.cells.cursor : FIRST_CELL.cursor;
	selectOnSlide({ names: new Set([name]), text, cells: cells ?? { cursor } });
}
