import {
	choice,
	finiteNumber,
	givenText,
	offsetNumber,
	optionalFlag,
	optionalText,
	textList,
	wholeNumber,
} from "../../model/arguments.ts";
import { chosenShape, forgetChosenShape } from "../../model/chosen-shape.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import {
	currentPosition,
	currentSlide,
	type SelectMode,
	selectAllSlides,
	selectSlide,
	stepSlide,
} from "../../model/document.ts";
import { isAtParagraphStart, stepLevel } from "../../model/lists.ts";
import {
	editedObject,
	editedTable,
	findObject,
	selectedObjects,
	selectObjects,
	selectText,
} from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { onSlide } from "../../model/slide-command.ts";
import type { CellPosition, CellSelection, DrawnTable } from "../../model/table.ts";
import { cellAt, cellObject } from "../../model/table-cells.ts";
import { plainText } from "../../model/text.ts";
import { typeText } from "../../model/type-text.ts";
import { t } from "../../text.ts";
import { holdsSelection } from "./logic/holds-selection.ts";
import { objectsInside } from "./logic/objects-inside.ts";
import { toggleNames } from "./logic/toggle-names.ts";

const SLIDE_MODES: readonly SelectMode[] = ["single", "toggle", "range"];
const OBJECT_MODES = ["single", "toggle"] as const;

type ObjectMode = (typeof OBJECT_MODES)[number];

function objectMode(args: Arguments): ObjectMode {
	return choice(args, "mode", { choices: OBJECT_MODES, usual: "single" });
}

/** The object of the current slide named `name`. Throws when there is none. */
function objectNamed(name: string): DrawnObject {
	const object = findObject(name);
	if (object !== undefined) return object;
	throw new Error(t("problem.no-object", { name, number: currentPosition() ?? 0 }));
}

function select(names: readonly string[], mode: ObjectMode): void {
	const selected = selectedObjects().map((object) => object.name);
	selectObjects(mode === "single" ? names : toggleNames(selected, names));
}

/** The objects a person can pick on the slide, back to front: hidden ones are not drawn. */
function shownObjects(): DrawnObject[] {
	return (currentSlide()?.objects ?? []).filter((object) => !object.hidden);
}

/** Selects the object after the selected ones in drawing order, or the one before them, going round at the ends. */
function selectNeighbour(direction: "next" | "previous"): void {
	const objects = shownObjects();
	const selected = new Set(selectedObjects().map((object) => object.name));
	const holds = (object: DrawnObject) => holdsSelection(object, selected);
	const neighbour =
		direction === "next"
			? (objects[objects.findLastIndex(holds) + 1] ?? objects[0])
			: objects.at(Math.max(objects.findIndex(holds), 0) - 1);
	if (neighbour !== undefined) selectObjects([neighbour.name]);
}

/** The place that the `cell` argument gives as [row, column], or undefined when it is left out. Throws when it holds anything else. */
function givenCell({ cell }: Arguments): CellPosition | undefined {
	if (cell === undefined) return undefined;
	const [row, column]: unknown[] = Array.isArray(cell) && cell.length === 2 ? cell : [];
	if (typeof row === "number" && typeof column === "number") return { row, column };
	throw new Error(t("problem.cell"));
}

/** What holds the text that a command names: an object, or a cell of a table with where that is. */
interface Holder {
	readonly object: DrawnObject;
	readonly cells?: CellSelection;
}

/** The cell of a table that arguments name, or the one that has the cursor, or its first one. Throws when the table has no such cell. */
function cellIn(object: DrawnObject, table: DrawnTable, args: Arguments): Holder {
	const edited = editedTable();
	const cursor = edited?.object === object ? edited.cells.cursor : { row: 1, column: 1 };
	const place = givenCell(args) ?? cursor;
	const cell = cellAt(table, place);
	if (cell === undefined) throw new Error(t("problem.no-cell", { name: object.name, ...place }));
	const { row, column } = cell;
	return { object: cellObject(object, cell), cells: { cursor: { row, column } } };
}

/** What holds the text of an object that arguments name. Throws when they name a cell of an object that is no table. */
function holderIn(object: DrawnObject, args: Arguments): Holder {
	if (object.table !== null) return cellIn(object, object.table, args);
	if (givenCell(args) !== undefined) {
		throw new Error(t("problem.no-table", { name: object.name }));
	}
	return { object };
}

/** The number of characters in an object's text. Throws when it cannot hold text. */
function textLength({ name, text }: DrawnObject): number {
	if (text === null) throw new Error(t("problem.cannot-hold-text", { name }));
	return plainText(text).length;
}

/** The offset an argument holds. Throws when the object holds fewer characters. */
function offsetIn(object: DrawnObject, args: Arguments, name: string): number {
	const count = textLength(object);
	const offset = offsetNumber(args, name);
	if (offset <= count) return offset;
	throw new Error(t("problem.text-length", { name: object.name, count }));
}

function onlySelected(): DrawnObject {
	const [object, ...others] = selectedObjects();
	if (object === undefined || others.length > 0) throw new Error(t("problem.select-one"));
	return object;
}

function editText(args: Arguments): void {
	const name = optionalText(args, "object");
	const { object, cells } = holderIn(name === undefined ? onlySelected() : objectNamed(name), args);
	const length = textLength(object);
	const isAtEnd = args.at === undefined || args.at === "end";
	const cursor = isAtEnd ? length : offsetIn(object, args, "at");
	selectText(object.name, { start: cursor, end: cursor }, cells);
}

/** The object whose text is being edited. Throws while none is. */
function editedNow(): DrawnObject {
	const object = editedObject();
	if (object === undefined) throw new Error(t("problem.no-cursor"));
	return object;
}

/** The object being edited: of a cell, its table. Throws while none is. */
function editedWhole(): DrawnObject {
	return editedTable()?.object ?? editedNow();
}

/** Selects characters. With `backward`, as when a person selects leftwards, the text cursor is at their start. */
function selectCharacters(args: Arguments): void {
	const name = optionalText(args, "object");
	const { object, cells } = holderIn(name === undefined ? editedWhole() : objectNamed(name), args);
	const start = offsetIn(object, args, "start");
	const end = offsetIn(object, args, "end");
	if (end < start) throw new Error(t("problem.text-range"));
	const isBackward = optionalFlag(args, "backward") ?? false;
	selectText(object.name, { start, end, isBackward }, cells);
}

function selectAll(): void {
	const edited = editedObject();
	if (edited === undefined) selectObjects(shownObjects().map((object) => object.name));
	else selectText(edited.name, { start: 0, end: textLength(edited) });
}

/** Escape: takes back the choice of a shape to draw, or ends the editing of text, or selects nothing. */
function selectNone(): void {
	if (chosenShape() !== null) {
		forgetChosenShape();
		return;
	}
	const edited = editedObject();
	selectObjects(edited === undefined ? [] : [edited.name]);
}

export const commands: Commands = {
	"slide.select": {
		run(args) {
			const position = wholeNumber(args, "slide");
			selectSlide(position, choice(args, "mode", { choices: SLIDE_MODES, usual: "single" }));
		},
	},
	"slide.select-all": onSlide(selectAllSlides),
	"slide.next": onSlide(() => stepSlide(1)),
	"slide.previous": onSlide(() => stepSlide(-1)),
	"object.select": onSlide((args) => {
		const mode = objectMode(args);
		const objects = textList(args, "objects").map(objectNamed);
		select(
			objects.map((object) => object.name),
			mode,
		);
	}),
	"select.area": onSlide((args) => {
		const mode = objectMode(args);
		const area = {
			left: finiteNumber(args, "left"),
			top: finiteNumber(args, "top"),
			width: finiteNumber(args, "width"),
			height: finiteNumber(args, "height"),
		};
		const inside = objectsInside(shownObjects(), area);
		select(
			inside.map((object) => object.name),
			mode,
		);
	}),
	"select.all": onSlide(selectAll),
	"select.none": onSlide(selectNone),
	"select.next": onSlide(() => selectNeighbour("next")),
	"select.previous": onSlide(() => selectNeighbour("previous")),
	"text.edit": onSlide(editText),
	"text.type": onSlide((args) => {
		editedNow();
		const text = givenText(args, "text");
		if (text === "\t" && isAtParagraphStart()) stepLevel(1);
		else typeText(text);
	}),
	"text.select": onSlide(selectCharacters),
};
