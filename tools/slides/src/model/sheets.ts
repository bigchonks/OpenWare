import { withNotesPage } from "./change-notes.ts";
import type { ColourMode } from "./colour-mode.ts";
import { commentThreads } from "./comment-threads.ts";
import { handoutFooters } from "./handout-footers.ts";
import type { OfficePackage } from "./package.ts";
import { onPaper, type Paper } from "./paper.ts";
import type { Sheet } from "./pdf-sheet.ts";
import { type HandoutLayout, handoutSheets, notesSheets, slideSheets } from "./pdf-slide-sheets.ts";
import { commentSheets, outlineSheets } from "./pdf-written-sheets.ts";
import { type Presentation, readPresentation } from "./presentation.ts";

/** What the pages of a presentation hold: its slides one by one, on handouts or with their notes, or its outline. */
export const SHEET_CONTENTS = ["slides", "handouts", "notes", "outline"] as const;
type SheetContents = (typeof SHEET_CONTENTS)[number];

/** How a presentation is laid out on pages. */
export interface SheetOptions extends HandoutLayout {
	/** The positions of the slides they hold, from 1, in the order they come in. */
	readonly positions: readonly number[];
	readonly what: SheetContents;
	/** Whether a thin border goes round each slide. */
	readonly frame: boolean;
	/** Whether pages that list the comments follow the slides that have any. */
	readonly comments: boolean;
	readonly colour: ColourMode;
	readonly paper: Paper;
}

/** Pages to draw. */
export interface SheetSet {
	/** The presentation they show, whose images they name. */
	readonly pack: OfficePackage;
	readonly sheets: readonly Sheet[];
	/** Whether their images are drawn without their colours. */
	readonly isGrey: boolean;
}

/** The package with a notes page for every slide, as the notes master lays it out. */
function withNotesPages(pack: OfficePackage): OfficePackage {
	return readPresentation(pack).slides.reduce(
		(current, slide) => withNotesPage(current, slide.path).pack,
		pack,
	);
}

/** The pages without those of comments. */
async function contentSheets(
	pack: OfficePackage,
	presentation: Presentation,
	options: SheetOptions,
): Promise<Sheet[]> {
	const { size, notesSize } = presentation;
	const listed = options.positions.flatMap((position) => {
		const slide = presentation.slides[position - 1];
		return slide === undefined ? [] : [{ slide, position }];
	});
	const slides = listed.map(({ slide }) => slide);
	const look = { size, hasFrame: options.frame, colour: options.colour };
	switch (options.what) {
		case "outline":
			return outlineSheets(listed, notesSize);
		case "notes":
			return notesSheets(slides, look, notesSize);
		case "handouts":
			return handoutSheets(slides, look, options, {
				size: notesSize,
				footersOn: (page) => handoutFooters(pack, page),
			});
		default:
			return slideSheets(slides, look);
	}
}

/** A page followed by those that list the comments on its slides. */
async function withComments(
	pack: OfficePackage,
	{ slides }: Presentation,
	sheet: Sheet,
): Promise<Sheet[]> {
	const lists = sheet.slides.map((slide) => {
		const threads = commentThreads(pack, slide.path);
		return threads.length === 0
			? []
			: commentSheets(threads, slides.indexOf(slide) + 1, sheet.size);
	});
	return [sheet, ...(await Promise.all(lists)).flat()];
}

/** Lays a presentation out on pages. */
export async function layOutSheets(start: OfficePackage, options: SheetOptions): Promise<SheetSet> {
	const pack = options.what === "notes" ? withNotesPages(start) : start;
	const presentation = readPresentation(pack);
	const contents = await contentSheets(pack, presentation, options);
	const listed = options.comments
		? await Promise.all(contents.map((sheet) => withComments(pack, presentation, sheet)))
		: [contents];
	return {
		pack,
		sheets: listed.flat().map((sheet) => onPaper(sheet, options.paper)),
		isGrey: options.colour !== "colour",
	};
}
