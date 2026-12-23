import type { PressPlace } from "@openware/tool-sdk/headless";
import { choice, flag } from "../../model/arguments.ts";
import { sentenceAround, wordAround } from "../../model/boundaries.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { currentDocument, select, selection } from "../../model/document.ts";
import type { Drawing } from "../../model/drawing.ts";
import {
	cursorArea,
	type ObjectArea,
	objectAreas,
	type PageArea,
	selectedAreas,
} from "../../model/hit-test.ts";
import { readInline } from "../../model/inline.ts";
import type { Layout } from "../../model/layout.ts";
import { keepsGoal, lineAt, lineEnd, MOVES, moveFrom, placeToX } from "../../model/movement.ts";
import type { AnchoredDrawing } from "../../model/open-document.ts";
import {
	lengthOf,
	paragraphAt,
	placeArgument,
	rangeArgument,
	storyAt,
} from "../../model/places.ts";
import {
	compareSpots,
	cursorAt,
	isEmpty,
	rangeOf,
	type Selection,
	type TextSelection,
} from "../../model/selection.ts";
import { currentLayout, orderedObjects } from "../../model/state.ts";
import type { ParagraphBlock } from "../../model/stories.ts";
import { t } from "../../text.ts";

const UNITS = ["word", "sentence", "line", "paragraph"] as const;

type Unit = (typeof UNITS)[number];

/** The cursor, or the start of the text while objects are selected. */
function cursorPlace(): PressPlace {
	const selected = selection();
	if (selected.kind === "text") return { in: selected.in, ...selected.head };
	return anchorOf(selected.names[0] ?? "") ?? { in: null, paragraph: 1, offset: 0 };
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

/** Whether a paragraph's mark can be selected: not before a table, and not the last one's. */
function hasMarkToTake({ story, number }: ParagraphBlock): boolean {
	const { blocks, paragraphs } = story;
	const paragraph = paragraphs[number - 1];
	if (paragraph === undefined) return false;
	return blocks[blocks.indexOf(paragraph) + 1]?.kind === "paragraph";
}

function unitAround(unit: Unit, paragraph: ParagraphBlock, place: PressPlace) {
	const { text } = readInline(paragraph.element);
	if (unit === "word") return wordAround(text, place.offset);
	if (unit === "sentence") return sentenceAround(text, place.offset);
	const line = lineAt(currentLayout(), place);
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
		const from = placeArgument(document, args, cursorPlace());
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

/** Where Left and Right take a selection: to the edge on their side. */
function collapsed(selected: TextSelection, to: string): TextSelection | undefined {
	if (isEmpty(selected) || !to.startsWith("character-")) return undefined;
	const { anchor, head } = selected;
	const [start, end] = compareSpots(anchor, head) <= 0 ? [anchor, head] : [head, anchor];
	return cursorAt({ in: selected.in, ...(to === "character-left" ? start : end) });
}

const move: Command = {
	run(args) {
		const to = choice(args, "to", { choices: MOVES, usual: undefined });
		const extend = flag(args, "extend");
		if (to === undefined)
			throw new Error(t("problem.choice", { name: "to", choices: MOVES.join(", ") }));
		const selected = selection();
		if (selected.kind === "objects") return;
		const edge = extend ? undefined : collapsed(selected, to);
		if (edge !== undefined) {
			select(edge);
			return;
		}
		const layout = currentLayout();
		const from = { in: selected.in, ...selected.head };
		const goal = selected.goal ?? placeToX(layout, from);
		const next = cursorAt(moveFrom(to, { layout, from, extend, goal }));
		const anchor = extend ? selected.anchor : next.anchor;
		select({ ...next, anchor, ...(keepsGoal(to) ? { goal } : {}) });
	},
};

const selectAll: Command = {
	run() {
		const { in: where } = cursorPlace();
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

const selectNone: Command = {
	run() {
		const selected = selection();
		if (selected.kind === "objects") {
			select(cursorAt(cursorPlace()));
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
	readonly text: ReadonlyMap<number, readonly PageArea[]>;
	readonly objects: readonly ObjectArea[];
	readonly cursor: PageArea | undefined;
}

let lastAreas: SelectedAreas | undefined;

function readAreas(layout: Layout, selected: Selection): SelectedAreas {
	if (selected.kind === "objects") {
		const objects = objectAreas(layout, selected.names);
		return { layout, selected, text: new Map(), objects, cursor: undefined };
	}
	const text = Map.groupBy(selectedAreas(layout, selected), ({ page }) => page);
	return { layout, selected, text, objects: [], cursor: cursorArea(layout, selected) };
}

/** What a page shows of the selection. Every page asks, so the areas are worked out once for them all. */
export function areasOnPage(page: number) {
	const layout = currentLayout();
	const selected = selection();
	if (lastAreas?.layout !== layout || lastAreas.selected !== selected) {
		lastAreas = readAreas(layout, selected);
	}
	const { text, objects, cursor } = lastAreas;
	return {
		text: text.get(page) ?? [],
		objects: objects.filter((each) => each.page === page),
		cursor: cursor?.page === page ? cursor : undefined,
	};
}
