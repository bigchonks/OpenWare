import { type ColourMode, inColourMode } from "./colour-mode.ts";
import { NO_FILL } from "./fill.ts";
import type { NotesPage } from "./notes-page.ts";
import type { DrawnObject } from "./objects.ts";
import type { Sheet, SheetSize } from "./pdf-sheet.ts";
import { drawBehind, drawObjects, drawRules, drawSlide, type SlidePlace } from "./pdf-slide.ts";
import type { DrawnSlide } from "./presentation.ts";
import type { SheetCanvas } from "./sheet-canvas.ts";

/** How slides are laid out on the pages of a handout. */
export interface HandoutLayout {
	readonly perPage: HandoutCount;
	/** Whether the slides run across, then down, or down, then across. */
	readonly order: "horizontal" | "vertical";
}

/** How many slides a handout's page can have. */
export const HANDOUT_COUNTS = [1, 2, 3, 4, 6, 9] as const;
export type HandoutCount = (typeof HANDOUT_COUNTS)[number];

/** The pages of a handout: their size in points, and the headers and footers that the page with a number, from 1, shows. */
interface HandoutPages {
	readonly size: SheetSize;
	footersOn(page: number): readonly DrawnObject[];
}

/** What the slides of a presentation are drawn with. */
export interface SlideLook {
	/** The size of the slides, in points. */
	readonly size: SheetSize;
	/** Whether a thin border goes round each slide. */
	readonly hasFrame: boolean;
	readonly colour: ColourMode;
}

/** The columns and rows of a handout's page. Beside three slides are lines to write on. */
const GRIDS: Readonly<Record<HandoutCount, { readonly columns: number; readonly rows: number }>> = {
	1: { columns: 1, rows: 1 },
	2: { columns: 1, rows: 2 },
	3: { columns: 2, rows: 3 },
	4: { columns: 2, rows: 2 },
	6: { columns: 2, rows: 3 },
	9: { columns: 3, rows: 3 },
};

/** The room round the slides of a handout and between them, in points. */
const MARGIN = 48;
const GAP = 24;

/** How many lines there are to write on beside a slide. */
const RULES = 7;

/** Draws a slide with the frame and in the colours of a look. */
async function drawInLook(
	canvas: SheetCanvas,
	slide: DrawnSlide,
	{ size, hasFrame, colour }: SlideLook,
	place: Omit<SlidePlace, "hasFrame">,
): Promise<void> {
	await drawSlide(canvas, inColourMode(slide, colour), size, { ...place, hasFrame });
}

/** Pages that are a slide each. */
export function slideSheets(slides: readonly DrawnSlide[], look: SlideLook): Sheet[] {
	return slides.map((slide) => ({
		size: look.size,
		slides: [slide],
		draw: (canvas) => drawInLook(canvas, slide, look, { left: 0, top: 0, scale: 1 }),
	}));
}

async function drawNotes(
	canvas: SheetCanvas,
	{ slide, page, size }: { slide: DrawnSlide; page: NotesPage; size: SheetSize },
	look: SlideLook,
): Promise<void> {
	const { objects, ...behind } = inColourMode(page, look.colour);
	const backdrop = await drawBehind(canvas, behind, size);
	for (const object of objects) {
		if (object.placeholder === "sldImg") {
			const { left, top, width } = object;
			await drawInLook(canvas, slide, look, { left, top, scale: width / look.size.width });
		} else {
			await drawObjects(canvas, [object], backdrop);
		}
	}
}

/** Pages of notes, `size` points large, laid out as the notes master says. A slide without one is left out. */
export function notesSheets(
	slides: readonly DrawnSlide[],
	look: SlideLook,
	size: SheetSize,
): Sheet[] {
	return slides.flatMap((slide) => {
		const page = slide.notesPage;
		if (page === null) return [];
		const draw = (canvas: SheetCanvas) => drawNotes(canvas, { slide, page, size }, look);
		return [{ size, slides: [slide], draw }];
	});
}

/** The column and row, from 0, of a slide on a handout's page, by its place among the page's slides. */
function cellOf(index: number, { perPage, order }: HandoutLayout): readonly [number, number] {
	const { columns, rows } = GRIDS[perPage];
	if (perPage === 3) return [0, index];
	return order === "vertical"
		? [Math.floor(index / rows), index % rows]
		: [index % columns, Math.floor(index / columns)];
}

/** Draws the headers and footers of a handout's page. */
async function drawFooters(
	canvas: SheetCanvas,
	objects: readonly DrawnObject[],
	{ size, colour }: { size: SheetSize; colour: ColourMode },
): Promise<void> {
	const page = inColourMode({ background: NO_FILL, behind: [], objects }, colour);
	const backdrop = await drawBehind(canvas, page, size);
	await drawObjects(canvas, page.objects, backdrop);
}

async function drawSlidesOnHandout(
	canvas: SheetCanvas,
	{ slides, size }: Pick<Sheet, "slides" | "size">,
	look: SlideLook,
	layout: HandoutLayout,
): Promise<void> {
	const { columns, rows } = GRIDS[layout.perPage];
	const slideSize = look.size;
	const width = (size.width - 2 * MARGIN - (columns - 1) * GAP) / columns;
	const height = (size.height - 2 * MARGIN - (rows - 1) * GAP) / rows;
	const scale = Math.min(width / slideSize.width, height / slideSize.height);
	for (const [index, slide] of slides.entries()) {
		const [column, row] = cellOf(index, layout);
		const cell = { left: MARGIN + column * (width + GAP), top: MARGIN + row * (height + GAP) };
		const left = cell.left + (width - slideSize.width * scale) / 2;
		const top = cell.top + (height - slideSize.height * scale) / 2;
		await drawInLook(canvas, slide, look, { left, top, scale });
		if (layout.perPage !== 3) continue;
		const beside = { left: cell.left + width + GAP, top, width, height: slideSize.height * scale };
		await drawRules(canvas, beside, RULES);
	}
}

/** Pages of a handout with several slides each. */
export function handoutSheets(
	slides: readonly DrawnSlide[],
	look: SlideLook,
	layout: HandoutLayout,
	{ size, footersOn }: HandoutPages,
): Sheet[] {
	const count = Math.ceil(slides.length / layout.perPage);
	return Array.from({ length: count }, (_, index) => {
		const start = index * layout.perPage;
		const sheet = { size, slides: slides.slice(start, start + layout.perPage) };
		const draw = async (canvas: SheetCanvas) => {
			await drawFooters(canvas, footersOn(index + 1), { size, colour: look.colour });
			await drawSlidesOnHandout(canvas, sheet, look, layout);
		};
		return { ...sheet, draw };
	});
}
