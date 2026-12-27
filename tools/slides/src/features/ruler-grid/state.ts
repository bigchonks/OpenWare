import type { SlidesGuide } from "@openware/tool-sdk/headless";
import { batch, createSignal } from "solid-js";
import {
	choice,
	givenChoice,
	optionalFlag,
	optionalNumberFrom,
	slideCoordinate,
} from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import { changeSlides, documentPackage, presentation } from "../../model/document.ts";
import {
	type DrawingGrid,
	gridOf,
	LEAST_SPACING,
	MOST_SPACING,
	POINTS_PER_CENTIMETRE,
	withGrid,
} from "../../model/drawing-grid.ts";
import {
	type DrawingGuides,
	guidePlace,
	guidesOf,
	MOST_GUIDES,
	withGuides,
} from "../../model/drawing-guides.ts";
import { editedCell, editedObject, editedTable, editedText } from "../../model/object-selection.ts";
import type { OfficePackage } from "../../model/package.ts";
import { placeOnSlide } from "../../model/place-on-slide.ts";
import {
	drawingGuides,
	gridlinesChosen,
	hasGridlines,
	hasRulers,
	setGridlinesChosen,
	setRulerChosen,
	setSmartGuides,
	shownGuides,
	smartGuides,
	takesGuides,
	takesRulers,
} from "../../model/slide-aids.ts";
import { plainText } from "../../model/text.ts";
import { isStacked, isTurned } from "../../model/text-direction.ts";
import { t } from "../../text.ts";
import { spacingName } from "./logic/spacing-name.ts";
import { textMarks } from "./logic/text-marks.ts";

type Orientation = SlidesGuide["orientation"];

const ORIENTATIONS: readonly Orientation[] = ["vertical", "horizontal"];

/** The spacings to choose from, in points. */
export const SPACINGS = {
	"8 grids per cm": POINTS_PER_CENTIMETRE / 8,
	"6 grids per cm": POINTS_PER_CENTIMETRE / 6,
	"5 grids per cm": POINTS_PER_CENTIMETRE / 5,
	"4 grids per cm": POINTS_PER_CENTIMETRE / 4,
	"3 grids per cm": POINTS_PER_CENTIMETRE / 3,
	"2 grids per cm": POINTS_PER_CENTIMETRE / 2,
	"1 cm": POINTS_PER_CENTIMETRE,
	"2 cm": 2 * POINTS_PER_CENTIMETRE,
	"3 cm": 3 * POINTS_PER_CENTIMETRE,
	"4 cm": 4 * POINTS_PER_CENTIMETRE,
	"5 cm": 5 * POINTS_PER_CENTIMETRE,
} as const;

type Spacing = keyof typeof SPACINGS | "Custom";

export const SPACING_NAMES = [...Object.keys(SPACINGS), "Custom"] as readonly Spacing[];

/** What the Grid and Guides dialog shows, by the names of its command's arguments. */
export interface GridSettings {
	readonly snapToGrid: boolean;
	readonly spacing: Spacing;
	/** In points. */
	readonly customSpacing: number;
	readonly displayGrid: boolean;
	readonly displayGuides: boolean;
	readonly smartGuides: boolean;
}

/** The Grid and Guides dialog, which runs view.grid-settings. */
export const gridDialog = commandDialog();

/** The open presentation. Only commands that are disabled while there is none ask for it. */
function openPackage(): OfficePackage {
	const pack = documentPackage();
	if (pack === null) throw new Error(t("problem.no-presentation"));
	return pack;
}

// Rulers

/** Where the slide's top-left corner is in the slide editor, in pixels, as the editor lays it out. */
const [slideCorner, setSlideCorner] = createSignal({ left: 0, top: 0 });

export { setSlideCorner, slideCorner };

/** How far the edited cell of a table is from the table's left side, in points; 0 while no cell is edited. */
function cellInset(columns: readonly number[]): number {
	const before = columns.slice(0, (editedCell()?.column ?? 1) - 1);
	return before.reduce((total, width) => total + width, 0);
}

/** Where the horizontal ruler marks the indents and tab stops of the paragraph that holds the text cursor. Undefined while there is none, or its lines do not run across the slide. */
export function cursorMarks(): ReturnType<typeof textMarks> | undefined {
	const [object, cursor] = [editedObject(), editedText()];
	const text = object?.text;
	if (object === undefined || !text || cursor === null) return undefined;
	const place = placeOnSlide(object);
	const isAcross = !(isTurned(text.direction) || isStacked(text.direction));
	const line = plainText(text).slice(0, cursor.start).split("\n").length - 1;
	const paragraph = text.paragraphs[line];
	if (place.rotation !== 0 || !isAcross || paragraph === undefined) return undefined;
	const left = place.left + cellInset(editedTable()?.table.columns ?? []);
	return textMarks(paragraph, {
		left: left + text.margins.left,
		right: left + place.width - text.margins.right,
	});
}

// Guides

/** The guides that a presentation without any gets: one down the middle of the slide and one across it. */
function centreGuides(): SlidesGuide[] {
	return ORIENTATIONS.map((orientation) => ({ orientation, position: centreFor(orientation) }));
}

/** How far a guide of an orientation can be from the slide's left or top edge. */
function reachFor(orientation: Orientation): number {
	const { width, height } = presentation()?.size ?? { width: 0, height: 0 };
	return orientation === "vertical" ? width : height;
}

function centreFor(orientation: Orientation): number {
	return guidePlace(reachFor(orientation) / 2);
}

/** A presentation's guides shown or hidden, with those at the slide's centre where it has none to show. */
function withGuidesShown({ guides }: DrawingGuides, isShown: boolean): DrawingGuides {
	const isEmpty = isShown && guides.length === 0;
	return { shown: isShown, guides: isEmpty ? centreGuides() : guides };
}

function showGuides(args: Arguments): void {
	const isShown = optionalFlag(args, "on") ?? shownGuides().length === 0;
	const isAsIs = isShown === shownGuides().length > 0;
	const pack = openPackage();
	if (!isAsIs) changeSlides(withGuides(pack, withGuidesShown(guidesOf(pack), isShown)));
}

function addGuide(args: Arguments): void {
	const orientation = givenChoice(args, "orientation", ORIENTATIONS);
	const at = optionalNumberFrom(args, "at", {
		label: "at",
		least: 0,
		most: reachFor(orientation),
		problem: "problem.range-points",
	});
	const guides = drawingGuides();
	if (guides.length >= MOST_GUIDES)
		throw new Error(t("problem.many-guides", { most: MOST_GUIDES }));
	const position = at === undefined ? centreFor(orientation) : guidePlace(at);
	const added = [...guides, { orientation, position }];
	changeSlides(withGuides(openPackage(), { shown: true, guides: added }));
}

/** The guide that a command's orientation and the place in its argument `name` tell, by its place among them all. Throws when there is none. */
function givenGuide(args: Arguments, name: string): { index: number; guide: SlidesGuide } {
	const orientation = givenChoice(args, "orientation", ORIENTATIONS);
	const position = guidePlace(slideCoordinate(args, name));
	const guides = drawingGuides();
	const index = guides.findIndex(
		(guide) => guide.orientation === orientation && guide.position === position,
	);
	const guide = guides[index];
	if (guide === undefined) throw new Error(t("problem.no-guide", { position }));
	return { index, guide };
}

/** Puts guides in place of the one at `index`. */
function replaceGuide(index: number, replacements: readonly SlidesGuide[]): void {
	const pack = openPackage();
	const { shown, guides } = guidesOf(pack);
	changeSlides(withGuides(pack, { shown, guides: guides.toSpliced(index, 1, ...replacements) }));
}

function moveGuide(args: Arguments): void {
	const { index, guide } = givenGuide(args, "from");
	const position = guidePlace(slideCoordinate(args, "to"));
	if (position === guide.position) return;
	const isOnSlide = position >= 0 && position <= reachFor(guide.orientation);
	replaceGuide(index, isOnSlide ? [{ ...guide, position }] : []);
}

// The grid

/** The settings of the grid and the guides as they are. */
function settingsNow(pack: OfficePackage): GridSettings {
	const { snaps, spacing } = gridOf(pack);
	return {
		snapToGrid: snaps,
		spacing: spacingName(spacing, SPACINGS) ?? "Custom",
		customSpacing: spacing,
		displayGrid: gridlinesChosen(),
		displayGuides: shownGuides().length > 0,
		smartGuides: smartGuides(),
	};
}

/** The spacing that arguments ask for, by its name and in points: a length given wins over a choice, and what is left out stays. */
function askedSpacing(
	args: Arguments,
	now: GridSettings,
): Pick<GridSettings, "spacing" | "customSpacing"> {
	const typed = optionalNumberFrom(args, "customSpacing", {
		label: t("grid.spacing"),
		least: LEAST_SPACING,
		most: MOST_SPACING,
		problem: "problem.range-points",
	});
	const spacing = choice(args, "spacing", { choices: SPACING_NAMES, usual: now.spacing });
	if (typed !== undefined) {
		return { spacing: spacingName(typed, SPACINGS) ?? "Custom", customSpacing: typed };
	}
	const isKept = spacing === "Custom" || spacing === now.spacing;
	return { spacing, customSpacing: isKept ? now.customSpacing : SPACINGS[spacing] };
}

/** The settings with those that arguments give in place of the ones as they are. Throws when they hold anything else. */
function askedSettings(args: Arguments): GridSettings {
	const now = settingsNow(openPackage());
	return {
		...askedSpacing(args, now),
		snapToGrid: optionalFlag(args, "snapToGrid") ?? now.snapToGrid,
		displayGrid: optionalFlag(args, "displayGrid") ?? now.displayGrid,
		displayGuides: optionalFlag(args, "displayGuides") ?? now.displayGuides,
		smartGuides: optionalFlag(args, "smartGuides") ?? now.smartGuides,
	};
}

/** What the dialog shows once `typed` is typed into it: a spacing that no grid can have stays as typed, for OK to answer. */
export function shownSettings(typed: Partial<GridSettings>): GridSettings {
	const { customSpacing = LEAST_SPACING, ...others } = typed;
	const isUsable = customSpacing >= LEAST_SPACING && customSpacing <= MOST_SPACING;
	if (isUsable) return askedSettings(typed);
	return { ...askedSettings(others), spacing: "Custom", customSpacing };
}

/** The package with a grid, or as it is where it has that one already. */
function withChangedGrid(pack: OfficePackage, grid: DrawingGrid): OfficePackage {
	const { snaps, spacing } = gridOf(pack);
	return snaps === grid.snaps && spacing === grid.spacing ? pack : withGrid(pack, grid);
}

function applySettings(args: Arguments): void {
	const settings = askedSettings(args);
	const { snapToGrid, customSpacing, displayGuides } = settings;
	const before = openPackage();
	const gridded = withChangedGrid(before, { snaps: snapToGrid, spacing: customSpacing });
	const isShown = shownGuides().length > 0;
	const changed =
		displayGuides === isShown
			? gridded
			: withGuides(gridded, withGuidesShown(guidesOf(gridded), displayGuides));
	batch(() => {
		setGridlinesChosen(settings.displayGrid);
		setSmartGuides(settings.smartGuides);
		if (changed !== before) changeSlides(changed);
	});
}

/** A command on what one of the views shows over or beside a slide, disabled in the others. Repeat has no use for it. */
function whereShown(isShown: () => boolean, run: Command["run"]): Command {
	return {
		run,
		disabled: () => presentation() === null || !isShown(),
		repeats: () => null,
	};
}

export const commands: Commands = {
	"view.ruler": whereShown(takesRulers, (args) => {
		setRulerChosen(optionalFlag(args, "on") ?? !hasRulers());
	}),
	"view.gridlines": whereShown(takesRulers, (args) => {
		setGridlinesChosen(optionalFlag(args, "on") ?? !hasGridlines());
	}),
	"view.guides": whereShown(takesGuides, showGuides),
	"view.add-guide": whereShown(takesGuides, addGuide),
	"view.move-guide": whereShown(takesGuides, moveGuide),
	"view.delete-guide": whereShown(takesGuides, (args) => {
		replaceGuide(givenGuide(args, "at").index, []);
	}),
	"view.grid-settings": {
		...whereShown(takesGuides, applySettings),
		dialog: (typed) => ({ ...askedSettings(typed) }),
	},
};
