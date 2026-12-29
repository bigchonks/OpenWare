import { createSignal } from "solid-js";
import { t } from "../text.ts";
import { numberWithin, optionalFlag } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { currentDocument } from "./document.ts";
import type { LaidPage } from "./layout.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { isOn } from "./properties.ts";
import { settingsOf, switchSetting, withSetting } from "./settings.ts";
import { pointsFromTwips, twipsOf } from "./units.ts";
import { showView, view } from "./view.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** The settings of the grid that are numbers, which the document holds. */
const MEASURES = [
	"horizontalSpacing",
	"verticalSpacing",
	"horizontalOrigin",
	"verticalOrigin",
	"verticalEvery",
	"horizontalEvery",
] as const;

export type GridMeasure = (typeof MEASURES)[number];

/** The settings that are on or off and say how the grid is looked at, which no document holds. */
const VIEW_SETTINGS = [
	"alignmentGuides",
	"pageGuides",
	"marginGuides",
	"paragraphGuides",
	"snapToObjects",
	"displayGridlines",
	"snapToGrid",
] as const;

export type GridViewSetting = (typeof VIEW_SETTINGS)[number];

/** The grid that a document is drawn with. Lengths are in points. */
interface DocumentGrid extends Readonly<Record<GridMeasure, number>> {
	/** Whether the grid starts at the corner of the margins, and not at its origin. */
	readonly useMargins: boolean;
}

type GridView = Readonly<Record<GridViewSetting, boolean>>;

/** All that the Grid and Guides dialog sets. */
export type GridSettings = DocumentGrid & GridView;

/** How a number of the grid is written. */
interface WrittenMeasure {
	readonly name: string;
	/** What it is in a document that does not tell. */
	readonly usual: number;
	readonly range: readonly [least: number, most: number];
	/** Whether it counts lines, and is no length. */
	readonly isCount?: boolean;
}

const WRITTEN: Readonly<Record<GridMeasure, WrittenMeasure>> = {
	horizontalSpacing: { name: "w:drawingGridHorizontalSpacing", usual: 9, range: [0.75, 1584] },
	verticalSpacing: { name: "w:drawingGridVerticalSpacing", usual: 9, range: [0.75, 1584] },
	horizontalOrigin: { name: "w:drawingGridHorizontalOrigin", usual: 72, range: [0, 1584] },
	verticalOrigin: { name: "w:drawingGridVerticalOrigin", usual: 72, range: [0, 1584] },
	// Upright lines are counted along the horizontal spacing.
	verticalEvery: {
		...{ name: "w:displayHorizontalDrawingGridEvery", usual: 1, range: [1, 100] },
		isCount: true,
	},
	horizontalEvery: {
		...{ name: "w:displayVerticalDrawingGridEvery", usual: 1, range: [1, 100] },
		isCount: true,
	},
};

/** The setting of a document whose grid does not start at its margins. */
const OWN_ORIGIN = "w:doNotUseMarginsForDrawingGridOrigin";

const FIRST_VIEW: GridView = {
	alignmentGuides: true,
	pageGuides: true,
	marginGuides: true,
	paragraphGuides: true,
	snapToObjects: true,
	displayGridlines: false,
	snapToGrid: false,
};

const [gridView, setGridView] = createSignal(FIRST_VIEW);

/** The least and the most that a number of the grid may be. */
export function measureRange(name: GridMeasure): readonly [least: number, most: number] {
	return WRITTEN[name].range;
}

// The document's grid

/** A number of the grid as a document tells it, or the usual one for a number that no grid can have. */
function savedMeasure(settings: XmlElement | undefined, name: GridMeasure): number {
	const { name: written, usual, range, isCount } = WRITTEN[name];
	const value = numberAttribute(findChild(settings, written), "w:val", Number.NaN);
	const measure = isCount ? value : pointsFromTwips(value);
	const [least, most] = range;
	return measure >= least && measure <= most ? measure : usual;
}

/** The grid of a document. */
function documentGrid({ pack, main }: OpenDocument): DocumentGrid {
	const settings = settingsOf(pack, main);
	const measures = MEASURES.map((name) => [name, savedMeasure(settings, name)] as const);
	return {
		...(Object.fromEntries(measures) as Record<GridMeasure, number>),
		useMargins: !isOn(findChild(settings, OWN_ORIGIN)),
	};
}

function measureElement(name: GridMeasure, value: number): XmlElement {
	const { name: written, isCount } = WRITTEN[name];
	return element(written, { "w:val": String(isCount ? value : twipsOf(value)) });
}

/** The package of a document with some settings of its grid changed. Those for how it is looked at are left out. */
export function withGrid(document: OpenDocument, given: Partial<GridSettings>): OfficePackage {
	const { pack, main } = document;
	const before = documentGrid(document);
	const after = { ...before, ...given };
	const startsOwn = before.useMargins && !after.useMargins;
	// Other editors have an origin of their own where the file tells none.
	const isWritten = (name: GridMeasure) =>
		after[name] !== before[name] || (startsOwn && name.endsWith("Origin"));
	const measured = MEASURES.filter(isWritten).reduce(
		(changed, name) => withSetting(changed, main, measureElement(name, after[name])),
		pack,
	);
	return switchSetting(measured, main, { name: OWN_ORIGIN, on: !after.useMargins });
}

// How the grid is looked at

/** Whether the grid shows over the pages, which it does in Print Layout alone. */
export function gridlinesShown(): boolean {
	return gridView().displayGridlines && view() === "print-layout";
}

/** Sets how the grid is looked at. Showing it goes to Print Layout. */
export function changeGridView(given: Partial<GridSettings>): void {
	const before = gridView();
	const own = VIEW_SETTINGS.map((name) => [name, given[name] ?? before[name]] as const);
	setGridView(Object.fromEntries(own) as Record<GridViewSetting, boolean>);
	if (given.displayGridlines) showView("print-layout");
}

/** Has a session look at the grid as at first, but for the settings that this device keeps. */
export function startGridView(kept: Partial<GridSettings>): void {
	setGridView(FIRST_VIEW);
	changeGridView(kept);
}

// Its settings together

/** The settings of the grid and the guides now. */
export function gridSettings(): GridSettings {
	return {
		...documentGrid(currentDocument()),
		...gridView(),
		displayGridlines: gridlinesShown(),
	};
}

function givenMeasure(args: Arguments, name: GridMeasure): number | undefined {
	const { range, isCount } = WRITTEN[name];
	const [least, most] = range;
	const values = { field: t(`ruler-gridlines.${name}`), least, most };
	const key = isCount ? "problem.field-between" : "problem.field-points";
	const message = t(key, values);
	const value = numberWithin(args[name], range, message);
	if (isCount && value !== undefined && !Number.isInteger(value)) throw new Error(message);
	return value;
}

/** The settings of the grid that arguments give, without those they leave out. Throws for any that is none. */
export function givenGrid(args: Arguments): Partial<GridSettings> {
	const given = [
		...MEASURES.map((name) => [name, givenMeasure(args, name)] as const),
		...[...VIEW_SETTINGS, "useMargins"].map((name) => [name, optionalFlag(args, name)] as const),
	];
	return Object.fromEntries(given.filter(([, value]) => value !== undefined));
}

// The grid on a page

/** Where the grid of a page starts, from the page's corner, and how far apart its lines are, in points. */
export interface PageGrid {
	readonly left: number;
	readonly top: number;
	/** How far before the page's other edges its lines stop as they are drawn. */
	readonly right: number;
	readonly bottom: number;
	readonly across: number;
	readonly down: number;
}

/** The grid as it lies on a page. */
export function gridOnPage({ margins }: Pick<LaidPage, "margins">): PageGrid {
	const grid = documentGrid(currentDocument());
	const { horizontalOrigin, verticalOrigin, useMargins } = grid;
	return {
		left: useMargins ? margins.left : horizontalOrigin,
		top: useMargins ? margins.top : verticalOrigin,
		right: useMargins ? margins.right : 0,
		bottom: useMargins ? margins.bottom : 0,
		across: grid.horizontalSpacing,
		down: grid.verticalSpacing,
	};
}
