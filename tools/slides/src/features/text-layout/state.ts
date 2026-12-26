import {
	choice,
	givenChoice,
	optionalFlag,
	optionalNumberFrom,
	wholeNumber,
} from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { formatParagraphs, paragraphsNow } from "../../model/format-paragraphs.ts";
import { textObjects } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { withTabStops } from "../../model/paragraph-properties.ts";
import { MOST_TABS, type TabStop } from "../../model/tab-stops.ts";
import { type DrawnText, MOST_COLUMNS, type TextFit } from "../../model/text.ts";
import { withTextAttributes, withTextFit } from "../../model/text-body.ts";
import { emuOf } from "../../model/units.ts";
import { element, withAttribute, type XmlElement } from "../../model/xml.ts";
import { commonValue } from "../../shared/common-value.ts";
import { t } from "../../text.ts";
import { changedStops, type StopChange } from "./logic/changed-stops.ts";

/** What a:bodyPr calls the directions of text. */
const DIRECTIONS = {
	horizontal: "horz",
	"rotate-90": "vert",
	"rotate-270": "vert270",
	stacked: "wordArtVert",
} as const;

type Direction = keyof typeof DIRECTIONS;

/** The element of a:bodyPr that each way to fit text to its object is, and what it does. */
const AUTOFITS = {
	"do-not-autofit": { name: "a:noAutofit", fit: "none" },
	"shrink-on-overflow": { name: "a:normAutofit", fit: "shrink" },
	"resize-shape": { name: "a:spAutoFit", fit: "shape" },
} as const satisfies Record<string, { name: string; fit: TextFit }>;

export type Autofit = keyof typeof AUTOFITS;

/** What a:tab calls the alignments of the Tabs dialog. */
const ALIGNMENTS = { Left: "l", Centre: "ctr", Right: "r", Decimal: "dec" } as const;

export type StopAlignment = keyof typeof ALIGNMENTS;

/** A tab stop as the Tabs dialog shows it, in points from the text's left edge. */
export interface NamedStop {
	readonly position: number;
	readonly alignment: StopAlignment;
}

/** What each choice takes, in the order that the interface lists them. */
export const DIRECTION_NAMES = Object.keys(DIRECTIONS) as Direction[];
export const AUTOFIT_NAMES = Object.keys(AUTOFITS) as Autofit[];
export const ALIGNMENT_NAMES = Object.keys(ALIGNMENTS) as StopAlignment[];
export const SIDES = ["left", "right", "top", "bottom"] as const;

/** The largest margin and space between columns, and the furthest tab stop, in points. */
export const MOST_SPACE = 1584;
export const MOST_TAB = 4032;
/** The nearest that the default tab stops are to each other, in points. */
export const LEAST_TAB = 1;
export { MOST_COLUMNS };

/** What acts on the selected shapes that hold text. The cells of a table have no columns and no fit of their own. */
function textShapes(): DrawnObject[] {
	return textObjects().filter(({ source }) => source.name !== "a:tc");
}

/** Changes how the text of the selected shapes is laid out. */
function changeShapes(change: (shape: XmlElement) => XmlElement): void {
	changeObjects(
		textShapes().map((object) => ({ object })),
		change,
	);
}

/** A number of points that an argument holds for a field, from 0. */
function pointsGiven(args: Arguments, name: string, label: string): number | undefined {
	const range = { label, least: 0, most: MOST_SPACE, problem: "problem.range-points" } as const;
	return optionalNumberFrom(args, name, range);
}

/** A length as files hold it, or undefined to leave the one there is. */
function emuGiven(points: number | undefined): number | undefined {
	return points === undefined ? undefined : emuOf(points);
}

/** Throws when a command is given nothing to change. */
function checkGiven(values: readonly unknown[], problem: Parameters<typeof t>[0]): void {
	if (values.every((value) => value === undefined)) throw new Error(t(problem));
}

function setDirection(args: Arguments): void {
	const vert = DIRECTIONS[givenChoice(args, "direction", DIRECTION_NAMES)];
	const objects = textObjects().map((object) => ({ object }));
	changeObjects(objects, (shape) => withTextAttributes(shape, { vert }));
}

function setAutofit(args: Arguments): void {
	const { name } = AUTOFITS[givenChoice(args, "mode", AUTOFIT_NAMES)];
	changeShapes((shape) => withTextFit(shape, element(name)));
}

function setMargins(args: Arguments): void {
	const [left, right, top, bottom] = SIDES.map((side) =>
		pointsGiven(args, side, t(`text-layout.${side}-margin`)),
	);
	checkGiven([left, right, top, bottom], "problem.margins");
	const insets = {
		lIns: emuGiven(left),
		rIns: emuGiven(right),
		tIns: emuGiven(top),
		bIns: emuGiven(bottom),
	};
	changeShapes((shape) => withTextAttributes(shape, insets));
}

function setWrap(args: Arguments): void {
	const isWrapped = optionalFlag(args, "on") ?? !(textLayoutShown().wraps ?? false);
	changeShapes((shape) => withTextAttributes(shape, { wrap: isWrapped ? "square" : "none" }));
}

// Columns

/** The columns that arguments give, those left out undefined. */
function givenColumns(args: Arguments) {
	const label = t("text-layout.number");
	const range = { label, least: 1, most: MOST_COLUMNS, problem: "problem.range" } as const;
	const number = optionalNumberFrom(args, "number", range);
	if (number !== undefined) wholeNumber({ [label]: number }, label);
	return { number, spacing: pointsGiven(args, "spacing", t("text-layout.spacing")) };
}

function setColumns(args: Arguments): void {
	const { number, spacing } = givenColumns(args);
	checkGiven([number, spacing], "problem.columns");
	const columns = { numCol: number, spcCol: emuGiven(spacing) };
	changeShapes((shape) => withTextAttributes(shape, columns));
}

/** What the Columns dialog reads once some of its settings are given, each null where the objects differ. */
export function columnsShown(args: Arguments = {}) {
	const { number, spacing } = givenColumns(args);
	const { columns, columnSpacing } = textLayoutShown();
	return { number: number ?? columns ?? null, spacing: spacing ?? columnSpacing ?? null };
}

/** The Columns dialog, which any part of the interface may open. */
export const columnsDialog = commandDialog();

// Tab stops

function namedStop({ position, alignment }: TabStop): NamedStop {
	const name = ALIGNMENT_NAMES.find((each) => ALIGNMENTS[each] === alignment);
	return { position, alignment: name ?? "Left" };
}

/** The place of a tab stop that a value is. Throws when it is anything else. */
function stopPosition(position: unknown): number {
	const range = {
		label: t("text-layout.tab-position"),
		least: 0,
		most: MOST_TAB,
		problem: "problem.range-points",
	} as const;
	const given = optionalNumberFrom({ position }, "position", range);
	if (given === undefined) throw new Error(t("problem.tab-stops"));
	return given;
}

function givenStop(value: unknown): NamedStop {
	if (typeof value !== "object" || value === null) throw new Error(t("problem.tab-stops"));
	const stop: Arguments = { ...value };
	return {
		position: stopPosition(stop.position),
		alignment: choice(stop, "alignment", { choices: ALIGNMENT_NAMES, usual: "Left" }),
	};
}

/** What arguments change in the tab stops of paragraphs. */
function givenStops({ stops = [], clear = [] }: Arguments): StopChange<NamedStop> {
	if (!Array.isArray(stops)) throw new Error(t("problem.tab-stops"));
	if (stops.length > MOST_TABS) throw new Error(t("problem.tab-count", { most: MOST_TABS }));
	if (clear !== "all" && !Array.isArray(clear)) throw new Error(t("problem.tab-clear"));
	return { set: stops.map(givenStop), clear: clear === "all" ? clear : clear.map(stopPosition) };
}

function givenDefault(args: Arguments): number | undefined {
	return optionalNumberFrom(args, "defaultStops", {
		label: t("text-layout.default-tabs"),
		least: LEAST_TAB,
		most: MOST_TAB,
		problem: "problem.range-points",
	});
}

function setTabs(args: Arguments): void {
	checkGiven([args.stops, args.clear, args.defaultStops], "problem.tab-settings");
	const [change, every] = [givenStops(args), givenDefault(args)];
	const hasChange = change.clear === "all" || change.clear.length + change.set.length > 0;
	const stopsOf = (stops: readonly TabStop[]) => changedStops(stops.map(namedStop), change);
	if (paragraphsNow().some(({ tabs }) => stopsOf(tabs.stops).length > MOST_TABS)) {
		throw new Error(t("problem.tab-count", { most: MOST_TABS }));
	}
	formatParagraphs((properties, { tabs }) => {
		const spaced =
			every === undefined
				? properties
				: withAttribute(properties, "defTabSz", String(emuOf(every)));
		if (!hasChange) return spaced;
		const stops = stopsOf(tabs.stops).map(({ position, alignment }) => ({
			position,
			alignment: ALIGNMENTS[alignment],
		}));
		return withTabStops(spaced, stops);
	});
}

/** The tab stops that all of some paragraphs have. */
function sharedStops(lists: readonly (readonly NamedStop[])[]): NamedStop[] {
	const [first = [], ...others] = lists;
	const isIn = (list: readonly NamedStop[], { position, alignment }: NamedStop) =>
		list.some((each) => each.position === position && each.alignment === alignment);
	return first.filter((stop) => others.every((list) => isIn(list, stop)));
}

/** What the Tabs dialog reads once some of its settings are given: the stops that all of the paragraphs have, and the space between the default ones, null where they differ. */
export function tabsShown(args: Arguments = {}) {
	const each = paragraphsNow().map(({ tabs }) => tabs);
	const stops = sharedStops(each.map((tabs) => tabs.stops.map(namedStop)));
	return {
		stops: changedStops(stops, givenStops(args)),
		defaultStops: givenDefault(args) ?? commonValue(each.map(({ every }) => every)) ?? null,
	};
}

/** The Tabs dialog, which any part of the interface may open. */
export const tabsDialog = commandDialog();

// What the interface shows

/** How the text of the selected shapes is laid out, each part undefined where they differ. */
export function textLayoutShown() {
	const texts = textShapes().flatMap(({ text }) => (text === null ? [] : [text]));
	const shared = <Value>(read: (text: DrawnText) => Value) => commonValue(texts.map(read));
	const direction = commonValue(textObjects().map(({ text }) => text?.direction));
	const fit = shared((text) => text.fit);
	return {
		direction: DIRECTION_NAMES.find((name) => DIRECTIONS[name] === direction),
		autofit: AUTOFIT_NAMES.find((name) => AUTOFITS[name].fit === fit),
		columns: shared((text) => text.columns),
		columnSpacing: shared((text) => text.columnSpacing),
		wraps: shared((text) => text.wraps),
		margins: {
			left: shared((text) => text.margins.left),
			right: shared((text) => text.margins.right),
			top: shared((text) => text.margins.top),
			bottom: shared((text) => text.margins.bottom),
		},
	};
}

/** A command on the text of shapes, disabled while none is selected. */
function onShapes(run: Command["run"]): Command {
	return { run, disabled: () => textShapes().length === 0 };
}

const hasNoText = () => textObjects().length === 0;

export const commands: Commands = {
	"text.direction": { run: setDirection, disabled: hasNoText },
	"text.columns": { ...onShapes(setColumns), dialog: columnsShown },
	"format.tabs": { run: setTabs, disabled: hasNoText, dialog: tabsShown },
	"text.autofit": onShapes(setAutofit),
	"text.margins": onShapes(setMargins),
	"text.wrap": onShapes(setWrap),
};
