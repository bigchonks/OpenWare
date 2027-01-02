import type {
	Slide,
	SlideObject,
	SlidesEffect,
	SlidesFill,
	SlidesLayout,
	SlidesLine,
	SlidesMaster,
	SlidesNotesHeaderFooter,
	SlidesPagePlaceholder,
	SlidesParagraph,
	SlidesPicture,
	SlidesPresentation,
	SlidesSection,
	SlidesSelection,
	SlidesState,
	SlidesTable,
	SlidesTableCell,
	SlidesText,
	SlidesTheme,
	SlidesTransition,
} from "@openware/tool-sdk/headless";
import { alternativeText, isDecorative } from "./alternative-text.ts";
import { canPlayApart } from "./animate-objects.ts";
import { animatedObject } from "./animated-object.ts";
import { collapsedSections } from "./collapsed-sections.ts";
import { endsAt } from "./connector-ends.ts";
import { idOf } from "./copy-objects.ts";
import {
	currentPosition,
	documentName,
	isSelected,
	presentation,
	problem,
	sections,
	selectionPane,
	slideName,
	slides,
	type TextRange,
} from "./document.ts";
import { editedPoints } from "./edited-points.ts";
import { type Glue, gluesOf } from "./glue.ts";
import type { NotesPage } from "./notes-page.ts";
import {
	croppedPicture,
	editedCell,
	editedObject,
	editedText,
	everyObject,
	selectedCells,
	selectedObjects,
} from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { placedObjects } from "./placed-objects.ts";
import type { DrawnSlide, Layout, Master } from "./presentation.ts";
import { promptOf } from "./prompt.ts";
import type { Section } from "./sections.ts";
import { drawingGuides, hasGridlines, hasRulers, shownGuides } from "./slide-aids.ts";
import { type SlideEffect, slideEffects } from "./slide-effects.ts";
import { START_NAMES } from "./start-names.ts";
import { slideCounts } from "./statistics.ts";
import { imageState } from "./stored-image.ts";
import type { CellPosition, DrawnCell, DrawnTable } from "./table.ts";
import { taskPaneName, taskPaneTab } from "./task-pane-name.ts";
import { type DrawnText, plainText } from "./text.ts";
import type { SlideTransition } from "./transition.ts";
import { loopsSound, soundName } from "./transition-sound.ts";
import { view } from "./view.ts";
import { wholePicture } from "./whole-picture.ts";

// The part of Slides' state type that this build answers. Each type names the fields it has; a
// feature that needs another adds it to the type and to the function below that makes it.

type TextNow = Omit<SlidesText, "paragraphs"> & {
	readonly paragraphs: readonly Pick<SlidesParagraph, "runs" | "level" | "end" | "label">[];
};

type PictureNow = Omit<SlidesPicture, "artisticEffect">;

type CellNow = Omit<SlidesTableCell, "text"> & { readonly text: TextNow };

type TableNow = Omit<SlidesTable, "cells"> & { readonly cells: readonly (readonly CellNow[])[] };

type ObjectNow = Pick<
	SlideObject,
	| "name"
	| "kind"
	| "placeholder"
	| "left"
	| "top"
	| "width"
	| "height"
	| "rotation"
	| "flipH"
	| "flipV"
	| "hidden"
	| "fill"
	| "line"
	| "prompt"
	| "altText"
	| "decorative"
	| "ends"
	| "glue"
> & {
	readonly text: TextNow | null;
	/** Also null for a picture whose image is of a kind that Slides does not read. */
	readonly picture: PictureNow | null;
	readonly children: readonly ObjectNow[];
	readonly table: TableNow | null;
};

/** An effect without what only the Animation Pane's dialogs change. */
type EffectNow = Omit<SlidesEffect, "repeat" | "afterAnimation" | "animateText">;

type SlideNow = Pick<
	Slide,
	| "master"
	| "layout"
	| "name"
	| "hidden"
	| "section"
	| "notes"
	| "notesPage"
	| "notesHeaderFooter"
	| "background"
	| "transition"
> & {
	readonly objects: readonly ObjectNow[];
	readonly effects: readonly EffectNow[];
};

type LayoutNow = Pick<SlidesLayout, "name"> & { readonly objects: readonly ObjectNow[] };

type MasterNow = Omit<
	SlidesMaster,
	"theme" | "objects" | "layouts" | "name" | "preserved" | "backgroundStyle"
> & {
	readonly theme: Pick<SlidesTheme, "name" | "colours" | "fonts" | "colourScheme" | "effects">;
	readonly objects: readonly ObjectNow[];
	readonly layouts: readonly LayoutNow[];
};

type PresentationNow = Pick<
	SlidesPresentation,
	"name" | "size" | "drawingGuides" | "statistics"
> & {
	readonly masters: readonly MasterNow[];
};

type SelectionNow = Pick<
	SlidesSelection,
	"slides" | "objects" | "editing" | "text" | "pane" | "cell" | "cells"
>;

/** The state of the presentation, without what the session knows of its commands. */
export type DocumentState = Pick<
	SlidesState,
	| "ruler"
	| "gridlines"
	| "guides"
	| "current"
	| "view"
	| "problem"
	| "sections"
	| "taskPane"
	| "taskPaneTab"
	| "status"
	| "editPoints"
> & {
	readonly presentation: PresentationNow;
	readonly slides: readonly SlideNow[];
	readonly selection: SelectionNow;
};

function fillState({ kind, colour }: SlidesFill): SlidesFill {
	return { kind, colour };
}

function lineState({ kind, colour, width }: SlidesLine): SlidesLine {
	return { kind, colour, width };
}

function textState(text: DrawnText): TextNow {
	return {
		paragraphs: text.paragraphs.map(({ runs, level, end, label }) => ({ runs, level, end, label })),
		margins: text.margins,
	};
}

function pictureState(object: DrawnObject): PictureNow | null {
	const { kind, image: path, crop, imageAdjustments } = object;
	const image = kind === "picture" && path !== null ? imageState(path) : undefined;
	if (image === undefined) return null;
	const { width } = wholePicture(object, crop);
	const { recolour: _, clearColour: _clear, isCorrected: _is, ...adjustments } = imageAdjustments;
	return {
		image,
		cropping: object === croppedPicture(),
		pictureWidth: width,
		...adjustments,
	};
}

/** How the state names the alignments of a cell's paragraphs, and the places of its text. Any other is as for a new table. */
const ALIGNMENTS: Readonly<Record<string, CellNow["align"]>> = { ctr: "centre", r: "right" };
const ANCHORS: Readonly<Record<string, CellNow["vertical"]>> = { ctr: "middle", b: "bottom" };

function cellState({ text, fill, borders, ...cell }: DrawnCell): CellNow {
	return {
		text: textState(text),
		rowSpan: cell.rowSpan,
		columnSpan: cell.columnSpan,
		merged: cell.isCovered,
		margins: text.margins,
		align: ALIGNMENTS[text.paragraphs[0]?.align ?? "l"] ?? "left",
		vertical: ANCHORS[text.anchor] ?? "top",
		fill: fillState(fill),
		borders: {
			left: lineState(borders.left),
			right: lineState(borders.right),
			top: lineState(borders.top),
			bottom: lineState(borders.bottom),
		},
	};
}

function tableState({ columns, rows, cells, style, options }: DrawnTable): TableNow {
	return { columns, rows, cells: cells.map((row) => row.map(cellState)), style, options };
}

function positionState({ row, column }: CellPosition): CellPosition {
	return { row, column };
}

/** What the state tells of lines and connectors alone. */
type LineNow = Pick<ObjectNow, "ends" | "glue">;

const NO_LINE: LineNow = { ends: null, glue: null };

/** The ends of the lines and connectors among the objects of a slide, and the names of what they are glued to. */
function linesState(objects: readonly DrawnObject[]): ReadonlyMap<DrawnObject, LineNow> {
	const placed = placedObjects(objects);
	const names = new Map(placed.map(({ object }) => [idOf(object), object.name]));
	const lines = placed.filter(({ object }) => object.kind === "connector");
	return new Map(
		lines.map(({ object, place }) => {
			const { start, end } = gluesOf(object.source);
			const nameOf = (glue: Glue | undefined) => names.get(glue?.id ?? "") ?? null;
			return [
				object,
				{ ends: endsAt(place, object), glue: { start: nameOf(start), end: nameOf(end) } },
			];
		}),
	);
}

function objectState(object: DrawnObject, lines: ReadonlyMap<DrawnObject, LineNow>): ObjectNow {
	return {
		...(lines.get(object) ?? NO_LINE),
		name: object.name,
		kind: object.kind,
		placeholder: object.placeholder,
		left: object.left,
		top: object.top,
		width: object.width,
		height: object.height,
		rotation: object.rotation,
		flipH: object.flipH,
		flipV: object.flipV,
		hidden: object.hidden,
		fill: fillState(object.fill),
		line: lineState(object.line),
		prompt: promptOf(object),
		altText: alternativeText(object.source),
		decorative: isDecorative(object.source),
		text: object.text === null ? null : textState(object.text),
		picture: pictureState(object),
		children: object.children.map((child) => objectState(child, lines)),
		table: object.table === null ? null : tableState(object.table),
	};
}

function objectsState(objects: readonly DrawnObject[]): ObjectNow[] {
	const lines = linesState(objects);
	return objects.map((object) => objectState(object, lines));
}

function layoutState({ name, objects }: Layout): LayoutNow {
	return { name, objects: objectsState(objects) };
}

function masterState({ theme, objects, layouts }: Master): MasterNow {
	const { name, colours, fonts, schemes } = theme;
	return {
		theme: { name, colours, fonts, colourScheme: schemes.colours, effects: schemes.effects },
		objects: objectsState(objects),
		layouts: layouts.map(layoutState),
	};
}

/** The placeholders of a notes page as the state names them, by the types that p:ph gives them. */
const PAGE_PLACEHOLDERS: Readonly<Record<string, SlidesPagePlaceholder>> = {
	hdr: "header",
	dt: "date",
	ftr: "footer",
	sldNum: "page-number",
	sldImg: "slide-image",
	body: "body",
};

function notesPageState({ objects }: NotesPage): SlidesPagePlaceholder[] {
	return objects.flatMap(({ placeholder }) => PAGE_PLACEHOLDERS[placeholder ?? ""] ?? []);
}

/** What a notes page shows of the Header and Footer dialog's items, which are all null for a slide without one. */
function notesFootersState(page: NotesPage | null): SlidesNotesHeaderFooter {
	const textOf = (type: string): string | null => {
		const shown = page?.objects.find(({ placeholder }) => placeholder === type);
		return shown === undefined ? null : plainText(shown.text);
	};
	return {
		header: textOf("hdr"),
		date: textOf("dt"),
		footer: textOf("ftr"),
		pageNumber: textOf("sldNum"),
	};
}

function sectionState({ id, name, slides: positions }: Section): SlidesSection {
	return { name, slides: positions, collapsed: collapsedSections().has(id) };
}

/** The name of the section that holds the slide at `position`, or null while there are no sections. */
function sectionNameAt(position: number): string | null {
	return sections().find((section) => section.slides.includes(position))?.name ?? null;
}

function transitionState(transition: SlideTransition): SlidesTransition {
	const { effect, choice, duration, sound, onMouseClick, after } = transition;
	return {
		name: choice?.name ?? (effect === null ? "None" : "Existing"),
		options: choice?.options ?? [],
		duration,
		sound: soundName(sound),
		loop: loopsSound(sound),
		onMouseClick,
		after,
	};
}

/** The options of an effect, with how the text of its object plays after them. */
function effectOptions({ chosen, first }: SlideEffect, object: DrawnObject): string[] {
	const hasSequence = canPlayApart(animatedObject(object));
	return hasSequence ? [...chosen, first.sequence] : [...chosen];
}

/** The effects of a slide on the objects it has, in the order they play. */
function effectsState({ effects, objects }: DrawnSlide): EffectNow[] {
	const byId = new Map(everyObject(objects).map((object) => [idOf(object), object]));
	return slideEffects(effects).flatMap((each) => {
		const object = byId.get(each.target);
		if (object === undefined) return [];
		const { step, start, duration, delay, trigger } = each.first;
		const clicked = trigger === null ? undefined : byId.get(trigger);
		const effect = each.effect?.name ?? (each.class === "path" ? "Custom Path" : "Custom");
		return [
			{
				object: object.name,
				class: each.class,
				effect,
				options: effectOptions(each, object),
				start: START_NAMES[start],
				step,
				duration,
				delay,
				trigger: clicked === undefined ? null : { kind: "object", name: clicked.name },
			},
		];
	});
}

function slideState(slide: DrawnSlide, index: number, masters: readonly Master[]): SlideNow {
	return {
		master: masters.indexOf(slide.master) + 1,
		layout: slide.layout.name,
		name: slideName(slide, index + 1),
		hidden: slide.hidden,
		section: sectionNameAt(index + 1),
		notes: slide.notes,
		notesPage: slide.notesPage === null ? null : notesPageState(slide.notesPage),
		notesHeaderFooter: notesFootersState(slide.notesPage),
		background: fillState(slide.background),
		transition: transitionState(slide.transition),
		objects: objectsState(slide.objects),
		effects: effectsState(slide),
	};
}

function rangeState({ start, end }: TextRange): TextRange {
	return { start, end };
}

/** The state of the open presentation as plain data. `status` is what the status bar reads. */
export function documentState(status: string): DocumentState {
	const open = presentation();
	const masters = open?.masters ?? [];
	const [text, cell] = [editedText(), editedCell()];
	const selected = slides().flatMap((slide, index) => (isSelected(slide) ? [index + 1] : []));
	return {
		presentation: {
			name: documentName(),
			size: open?.size ?? { width: 0, height: 0 },
			masters: masters.map(masterState),
			drawingGuides: drawingGuides(),
			statistics: slideCounts(slides()),
		},
		slides: slides().map((slide, index) => slideState(slide, index, masters)),
		sections: sections().map(sectionState),
		current: currentPosition(),
		selection: {
			slides: selected,
			objects: selectedObjects().map((object) => object.name),
			editing: editedObject()?.name ?? null,
			text: text === null ? null : rangeState(text),
			pane: selectionPane(),
			cell: cell === undefined ? null : positionState(cell),
			cells: selectedCells().map(positionState),
		},
		editPoints: editedPoints(),
		ruler: hasRulers(),
		gridlines: hasGridlines(),
		guides: shownGuides().length > 0,
		view: view(),
		problem: problem(),
		taskPane: taskPaneName(),
		taskPaneTab: taskPaneTab(),
		status,
	};
}
