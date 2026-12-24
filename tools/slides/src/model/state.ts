import type {
	Slide,
	SlideObject,
	SlidesFill,
	SlidesLayout,
	SlidesLine,
	SlidesMaster,
	SlidesPagePlaceholder,
	SlidesParagraph,
	SlidesPicture,
	SlidesPresentation,
	SlidesSelection,
	SlidesState,
	SlidesText,
	SlidesTheme,
} from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import {
	currentPosition,
	documentName,
	isSelected,
	presentation,
	problem,
	selectionPane,
	slideName,
	slides,
	type TextRange,
} from "./document.ts";
import type { NotesPage } from "./notes-page.ts";
import { editedObject, editedText, selectedObjects } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import type { DrawnSlide, Layout, Master } from "./presentation.ts";
import { promptOf } from "./prompt.ts";
import { imageState } from "./stored-image.ts";
import { taskPane } from "./task-pane.ts";
import type { DrawnText } from "./text.ts";
import { view } from "./view.ts";

// The part of Slides' state type that this build answers. Each type names the fields it has; a
// feature that needs another adds it to the type and to the function below that makes it.

type TextNow = Omit<SlidesText, "paragraphs" | "margins"> & {
	readonly paragraphs: readonly Pick<SlidesParagraph, "runs" | "level" | "end" | "label">[];
};

type PictureNow = Pick<SlidesPicture, "image">;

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
> & {
	readonly text: TextNow | null;
	/** Also null for a picture whose image is of a kind that Slides does not read. */
	readonly picture: PictureNow | null;
	readonly children: readonly ObjectNow[];
};

type SlideNow = Pick<
	Slide,
	"master" | "layout" | "name" | "hidden" | "section" | "notes" | "notesPage" | "background"
> & {
	readonly objects: readonly ObjectNow[];
};

type LayoutNow = Pick<SlidesLayout, "name"> & { readonly objects: readonly ObjectNow[] };

type MasterNow = Omit<
	SlidesMaster,
	"theme" | "objects" | "layouts" | "name" | "preserved" | "backgroundStyle"
> & {
	readonly theme: Pick<SlidesTheme, "name" | "colours" | "fonts">;
	readonly objects: readonly ObjectNow[];
	readonly layouts: readonly LayoutNow[];
};

type PresentationNow = Pick<SlidesPresentation, "name" | "size"> & {
	readonly masters: readonly MasterNow[];
};

type SelectionNow = Pick<SlidesSelection, "slides" | "objects" | "editing" | "text" | "pane">;

/** The state of the presentation, without what the session knows of its commands. */
export type DocumentState = Pick<
	SlidesState,
	"current" | "view" | "problem" | "taskPane" | "taskPaneTab" | "status"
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
	};
}

function pictureState({ kind, image: path }: DrawnObject): PictureNow | null {
	const image = kind === "picture" && path !== null ? imageState(path) : undefined;
	return image === undefined ? null : { image };
}

function objectState(object: DrawnObject): ObjectNow {
	return {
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
		text: object.text === null ? null : textState(object.text),
		picture: pictureState(object),
		children: object.children.map(objectState),
	};
}

function layoutState({ name, objects }: Layout): LayoutNow {
	return { name, objects: objects.map(objectState) };
}

function masterState({ theme, objects, layouts }: Master): MasterNow {
	const { name, colours, fonts } = theme;
	return {
		theme: { name, colours, fonts },
		objects: objects.map(objectState),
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

function slideState(slide: DrawnSlide, index: number, masters: readonly Master[]): SlideNow {
	return {
		master: masters.indexOf(slide.master) + 1,
		layout: slide.layout.name,
		name: slideName(slide, index + 1),
		hidden: slide.hidden,
		section: null,
		notes: slide.notes,
		notesPage: slide.notesPage === null ? null : notesPageState(slide.notesPage),
		background: fillState(slide.background),
		objects: slide.objects.map(objectState),
	};
}

function rangeState({ start, end }: TextRange): TextRange {
	return { start, end };
}

/** The state of the open presentation as plain data. `status` is what the status bar reads. */
export function documentState(status: string): DocumentState {
	const open = presentation();
	const masters = open?.masters ?? [];
	const text = editedText();
	const selected = slides().flatMap((slide, index) => (isSelected(slide) ? [index + 1] : []));
	return {
		presentation: {
			name: documentName(),
			size: open?.size ?? { width: 0, height: 0 },
			masters: masters.map(masterState),
		},
		slides: slides().map((slide, index) => slideState(slide, index, masters)),
		current: currentPosition(),
		selection: {
			slides: selected,
			objects: selectedObjects().map((object) => object.name),
			editing: editedObject()?.name ?? null,
			text: text === null ? null : rangeState(text),
			pane: selectionPane(),
		},
		view: view(),
		problem: problem(),
		taskPane: taskPane() === null ? null : t("format-shape.title"),
		taskPaneTab: null,
		status,
	};
}
