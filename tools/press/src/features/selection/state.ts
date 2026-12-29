import type { PressPlace } from "@openware/tool-sdk/headless";
import { choice, flag, requiredChoice } from "../../model/arguments.ts";
import { sentenceAround, wordAround } from "../../model/boundaries.ts";
import { forgetChosenShape } from "../../model/chosen-shape.ts";
import { endPickingColour, isPickingColour } from "../../model/colour-picking.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { currentDocument, select, selection } from "../../model/document.ts";
import { hasMarkToTake } from "../../model/dragged-places.ts";
import { type Drawing, holdsObject } from "../../model/drawing.ts";
import { endHighlighter, highlighter } from "../../model/highlighter.ts";
import {
	cellAreas,
	cursorArea,
	type ObjectArea,
	objectAreas,
	type PageArea,
	selectedAreas,
} from "../../model/hit-test.ts";
import { readInline } from "../../model/inline.ts";
import type { Layout } from "../../model/layout.ts";
import {
	keepsGoal,
	lineAt,
	lineEnd,
	MOVES,
	type Move,
	moveFrom,
	placeToX,
} from "../../model/movement.ts";
import type { AnchoredDrawing } from "../../model/open-document.ts";
import { endPainter, painter } from "../../model/painter.ts";
import {
	lengthOf,
	paragraphAt,
	placeArgument,
	rangeArgument,
	storyAt,
	tableAround,
} from "../../model/places.ts";
import {
	type CellSelection,
	compareSpots,
	cursorAt,
	cursorPlace,
	isEmpty,
	rangeOf,
	type Selection,
	type TextSelection,
} from "../../model/selection.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { currentLayout, orderedObjects } from "../../model/state.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { type CellStep, cellBeyond, selectedCells } from "../../model/table-grid.ts";
import { borderTool, setBorderTool } from "../../model/table-pen.ts";
import { t } from "../../text.ts";

const UNITS = ["word", "sentence", "line", "paragraph"] as const;

type Unit = (typeof UNITS)[number];

/** The cursor, or the start of the text while objects are selected. */
function currentPlace(): PressPlace {
	const selected = selection();
	const place =
		selected.kind === "objects" ? anchorOf(selected.names[0] ?? "") : cursorPlace(selected);
	return place ?? { in: null, paragraph: 1, offset: 0 };
}

function namesIn(drawing: Drawing): string[] {
	return [drawing.name, ...drawing.children.flatMap(namesIn)];
}

function objectNamed(name: string): AnchoredDrawing | undefined {
	return currentDocument().drawings.find(({ drawing }) => namesIn(drawing).includes(name));
}

/** The place in the text where the object with a name is anchored. */
function anchorOf(name: string): PressPlace | undefined {
	const anchored = objectNamed(name);
	if (anchored === undefined) return undefined;
	const { paragraph, offset } = anchored;
	return { in: paragraph.story.where, paragraph: paragraph.number, offset };
}

function unitAround(unit: Unit, paragraph: ParagraphBlock, place: PressPlace) {
	const { text } = readInline(paragraph.element);
	if (unit === "word") return wordAround(text, place.offset);
	if (unit === "sentence") return sentenceAround(text, place.offset);
	const line = lineAt(shownLayout(), place);
	return [line?.box.line.start ?? 0, line === undefined ? 0 : lineEnd(line)] as const;
}

const place: Command = {
	run: (args) => select(cursorAt(placeArgument(currentDocument(), args))),
};

const selectText: Command = {
	run(args) {
		const range = rangeArgument(currentDocument(), args);
		select({
			kind: "text",
			in: range.in,
			anchor: { paragraph: range.paragraph, offset: range.start },
			head: { paragraph: range.to, offset: range.end },
		});
	},
};

const selectUnit: Command = {
	run(args) {
		const unit = choice(args, "unit", { choices: UNITS, usual: "word" });
		const document = currentDocument();
		const from = placeArgument(document, args, currentPlace());
		const paragraph = paragraphAt(document, from);
		const { number } = paragraph;
		const spots = (start: number, end: number, to = number) =>
			select({
				kind: "text",
				in: from.in,
				anchor: { paragraph: number, offset: start },
				head: { paragraph: to, offset: end },
			});
		if (unit !== "paragraph") spots(...unitAround(unit, paragraph, from));
		else if (hasMarkToTake(paragraph)) spots(0, 0, number + 1);
		else spots(0, lengthOf(paragraph));
	},
};

/** The steps through the cells of a table that keys with Shift take the end of a selection of cells. */
const CELL_STEPS: Readonly<Partial<Record<Move, CellStep>>> = {
	"character-left": { rows: 0, columns: -1 },
	"character-right": { rows: 0, columns: 1 },
	"line-up": { rows: -1, columns: 0 },
	"line-down": { rows: 1, columns: 0 },
};

/** Takes the end of a selection of cells to the cell beside it, which other moves and the table's edge leave as it is. */
function extendCells({ anchor, head }: CellSelection, to: Move): void {
	const table = tableAround(currentDocument(), head);
	const step = CELL_STEPS[to];
	const next = step && cellBeyond(table, head, step);
	const extended = next && selectedCells(table, [anchor, next], "cell");
	if (extended !== undefined) select(extended);
}

/** The cursor that a key moves from selected cells: at the first one's start for Left, at the last one's end for Right, or else in the cell the selection ended in. */
function cursorFromCells({ cells, anchor, head }: CellSelection, to: Move): TextSelection {
	if (to !== "character-right") {
		const start = to === "character-left" ? (cells[0] ?? anchor) : head;
		return cursorAt({ in: start, paragraph: 1, offset: 0 });
	}
	const { where, paragraphs } = storyAt(currentDocument(), cells.at(-1) ?? head);
	const last = paragraphs.at(-1);
	return cursorAt({
		in: where,
		paragraph: last?.number ?? 1,
		offset: last === undefined ? 0 : lengthOf(last),
	});
}

/** Where Left and Right take a selection: to the edge on their side. */
function collapsed(selected: TextSelection, to: string): TextSelection | undefined {
	if (isEmpty(selected) || !to.startsWith("character-")) return undefined;
	const { anchor, head } = selected;
	const [start, end] = compareSpots(anchor, head) <= 0 ? [anchor, head] : [head, anchor];
	return cursorAt({ in: selected.in, ...(to === "character-left" ? start : end) });
}

/** Moves the cursor, or with `extend` the end of the selected text. */
function moveCursor(selected: TextSelection, to: Move, extend: boolean): void {
	const edge = extend ? undefined : collapsed(selected, to);
	if (edge !== undefined) {
		select(edge);
		return;
	}
	const layout = shownLayout();
	const from = { in: selected.in, ...selected.head };
	const goal = selected.goal ?? placeToX(layout, from);
	const next = cursorAt(moveFrom(to, { layout, from, extend, goal }));
	const anchor = extend ? selected.anchor : next.anchor;
	select({ ...next, anchor, ...(keepsGoal(to) ? { goal } : {}) });
}

/** Moves on from selected cells: Left and Right to their edge, other keys from the cell the cursor is in. */
function moveFromCells(selected: CellSelection, to: Move, extend: boolean): void {
	if (extend) {
		extendCells(selected, to);
		return;
	}
	const cursor = cursorFromCells(selected, to);
	if (to.startsWith("character-")) select(cursor);
	else moveCursor(cursor, to, false);
}

const move: Command = {
	run(args) {
		const to = requiredChoice(args, "to", MOVES);
		const extend = flag(args, "extend");
		const selected = selection();
		if (selected.kind === "text") moveCursor(selected, to, extend);
		else if (selected.kind === "cells") moveFromCells(selected, to, extend);
	},
};

const selectAll: Command = {
	run() {
		const { in: where } = currentPlace();
		let story = storyAt(currentDocument(), where);
		while (story.where !== null && "table" in story.where) {
			story = storyAt(currentDocument(), story.where.in ?? null);
		}
		const last = story.paragraphs.at(-1);
		if (last === undefined) return;
		select({
			kind: "text",
			in: story.where,
			anchor: { paragraph: 1, offset: 0 },
			head: { paragraph: last.number, offset: lengthOf(last) },
		});
	},
};

/** Turns Format Painter, the highlighter pen, Border Painter or the choice of a transparent colour off. Tells whether one was on. */
function putPenAway(): boolean {
	const isDrawing = highlighter() !== null || borderTool() !== null;
	const isOn = painter() !== "off" || isDrawing || isPickingColour();
	endPickingColour();
	endPainter();
	endHighlighter();
	setBorderTool(null);
	return isOn;
}

const selectNone: Command = {
	run() {
		if (putPenAway()) return;
		forgetChosenShape();
		const selected = selection();
		if (selected.kind !== "text") {
			select(cursorAt(currentPlace()));
			return;
		}
		if (selected.in !== null && "object" in selected.in) {
			select({ kind: "objects", names: [selected.in.object] });
			return;
		}
		const { to, end } = rangeOf(selected);
		select(cursorAt({ in: selected.in, paragraph: to, offset: end }));
	},
};

function objectNames(args: Arguments): string[] {
	const { objects } = args;
	const isName = (each: unknown): each is string => typeof each === "string";
	if (!Array.isArray(objects) || !objects.every(isName)) throw new Error(t("problem.object-names"));
	for (const name of objects) {
		if (objectNamed(name) === undefined) throw new Error(t("problem.no-object", { name }));
	}
	return objects;
}

/** The names selected once `names` are, or with `toggle` once each is added or taken out. */
function chosenNames(names: readonly string[], mode: "single" | "toggle"): Set<string> {
	const selected = selection();
	const chosen = new Set(mode === "toggle" && selected.kind === "objects" ? selected.names : []);
	for (const name of names) {
		if (!chosen.delete(name)) chosen.add(name);
	}
	return chosen;
}

const selectObjects: Command = {
	run(args) {
		const names = objectNames(args);
		const mode = choice(args, "mode", { choices: ["single", "toggle"], usual: "single" });
		const chosen = chosenNames(names, mode);
		if (chosen.size === 0) {
			const anchor = anchorOf(names[0] ?? "");
			if (anchor !== undefined) select(cursorAt(anchor));
			return;
		}
		const all = orderedObjects(currentLayout()).flatMap(({ drawing }) => namesIn(drawing));
		select({ kind: "objects", names: all.filter((name) => chosen.has(name)) });
	},
};

export const commands: Commands = {
	"text.place": place,
	"text.select": selectText,
	"select.unit": selectUnit,
	"text.move": move,
	"select.all": selectAll,
	"select.none": selectNone,
	"object.select": selectObjects,
};

/** What is selected, as it is drawn on the pages. */
interface SelectedAreas {
	readonly layout: Layout;
	readonly selected: Selection;
	/** The areas that selected text or cells cover on each page. */
	readonly text: ReadonlyMap<number, readonly PageArea[]>;
	readonly objects: readonly ObjectArea[];
	/** The groups that selected objects are inside of. */
	readonly groups: readonly ObjectArea[];
	readonly cursor: PageArea | undefined;
}

let lastAreas: SelectedAreas | undefined;

/** The names of the outermost groups around selected objects, without those selected themselves. */
function groupsAround({ objects }: Layout, names: readonly string[]): string[] {
	return objects
		.filter(({ drawing }) => names.some((name) => holdsObject(drawing, name)))
		.map(({ drawing }) => drawing.name)
		.filter((name) => !names.includes(name));
}

function readAreas(layout: Layout, selected: Selection): SelectedAreas {
	if (selected.kind === "objects") {
		const objects = objectAreas(layout, selected.names);
		const groups = objectAreas(layout, groupsAround(layout, selected.names));
		return { layout, selected, text: new Map(), objects, groups, cursor: undefined };
	}
	if (selected.kind === "cells") {
		const cells = Map.groupBy(cellAreas(layout, selected), ({ page }) => page);
		return { layout, selected, text: cells, objects: [], groups: [], cursor: undefined };
	}
	const text = Map.groupBy(selectedAreas(layout, selected), ({ page }) => page);
	const cursor = cursorArea(layout, selected);
	return { layout, selected, text, objects: [], groups: [], cursor };
}

/** An end of the selected text, and where it is drawn. */
interface SelectionEnd {
	readonly side: "start" | "end";
	readonly area: PageArea;
}

/** The ends of the selected text that are on a page, which a finger drags to change the selection. */
export function endsOnPage(page: number): readonly SelectionEnd[] {
	const selected = selection();
	if (selected.kind !== "text" || isEmpty(selected)) return [];
	const { paragraph, start, to, end } = rangeOf(selected);
	const ends = [
		{ side: "start", spot: { paragraph, offset: start } },
		{ side: "end", spot: { paragraph: to, offset: end } },
	] as const;
	return ends.flatMap(({ side, spot }) => {
		const area = cursorArea(shownLayout(), cursorAt({ in: selected.in, ...spot }));
		return area?.page === page ? [{ side, area }] : [];
	});
}

/** What a page shows of the selection. Every page asks, so the areas are worked out once for them all. */
export function areasOnPage(page: number) {
	const layout = shownLayout();
	const selected = selection();
	if (lastAreas?.layout !== layout || lastAreas.selected !== selected) {
		lastAreas = readAreas(layout, selected);
	}
	const { text, objects, groups, cursor } = lastAreas;
	return {
		text: text.get(page) ?? [],
		objects: objects.filter((each) => each.page === page),
		groups: groups.filter((each) => each.page === page),
		cursor: cursor?.page === page ? cursor : undefined,
	};
}
