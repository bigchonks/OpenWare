import type { NotesPage } from "./notes-page.ts";
import type { DrawnObject } from "./objects.ts";
import type { PdfCanvas } from "./pdf-canvas.ts";
import type { Sheet, SheetSize } from "./pdf-sheet.ts";
import { drawBehind, drawObjects, drawRules, drawSlide } from "./pdf-slide.ts";
import type { DrawnSlide } from "./presentation.ts";

/** How slides are laid out on the pages of a handout. */
export interface HandoutLayout {
	readonly perPage: HandoutCount;
	/** Whether the slides run across, then down, or down, then across. */
	readonly order: "horizontal" | "vertical";
}

/** How many slides a handout's page can have. */
export const HANDOUT_COUNTS = [1, 2, 3, 4, 6, 9] as const;
export type HandoutCount = (typeof HANDOUT_COUNTS)[number];

/** What the slides of a presentation are drawn with. */
export interface SlideLook {
	/** The size of the slides, in points. */
	readonly size: SheetSize;
	/** Whether a thin border goes round each slide. */
	readonly hasFrame: boolean;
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

/** Pages that are a slide each. */
export function slideSheets(slides: readonly DrawnSlide[], { size, hasFrame }: SlideLook): Sheet[] {
	return slides.map((slide) => ({
		size,
		slides: [slide],
		draw: (canvas) => drawSlide(canvas, slide, size, { left: 0, top: 0, scale: 1, hasFrame }),
	}));
}

/** Draws a slide's picture in the frame that the notes master gives it. */
async function drawSlideImage(
	canvas: PdfCanvas,
	slide: DrawnSlide,
	{ left, top, width }: DrawnObject,
	{ size, hasFrame }: SlideLook,
): Promise<void> {
	await drawSlide(canvas, slide, size, { left, top, scale: width / size.width, hasFrame });
}

async function drawNotes(
	canvas: PdfCanvas,
	{ slide, page, size }: { slide: DrawnSlide; page: NotesPage; size: SheetSize },
	look: SlideLook,
): Promise<void> {
	const backdrop = await drawBehind(canvas, page, size);
	for (const object of page.objects) {
		if (object.placeholder === "sldImg") await drawSlideImage(canvas, slide, object, look);
		else await drawObjects(canvas, [object], backdrop);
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
		const draw = (canvas: PdfCanvas) => drawNotes(canvas, { slide, page, size }, look);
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

async function drawHandout(
	canvas: PdfCanvas,
	{ slides, size }: Pick<Sheet, "slides" | "size">,
	{ size: slideSize, hasFrame }: SlideLook,
	layout: HandoutLayout,
): Promise<void> {
	const { columns, rows } = GRIDS[layout.perPage];
	const width = (size.width - 2 * MARGIN - (columns - 1) * GAP) / columns;
	const height = (size.height - 2 * MARGIN - (rows - 1) * GAP) / rows;
	const scale = Math.min(width / slideSize.width, height / slideSize.height);
	for (const [index, slide] of slides.entries()) {
		const [column, row] = cellOf(index, layout);
		const cell = { left: MARGIN + column * (width + GAP), top: MARGIN + row * (height + GAP) };
		const left = cell.left + (width - slideSize.width * scale) / 2;
		const top = cell.top + (height - slideSize.height * scale) / 2;
		await drawSlide(canvas, slide, slideSize, { left, top, scale, hasFrame });
		if (layout.perPage !== 3) continue;
		const beside = { left: cell.left + width + GAP, top, width, height: slideSize.height * scale };
		await drawRules(canvas, beside, RULES);
	}
}

/** Pages of a handout, `size` points large, with several slides each. */
export function handoutSheets(
	slides: readonly DrawnSlide[],
	look: SlideLook,
	layout: HandoutLayout,
	size: SheetSize,
): Sheet[] {
	const count = Math.ceil(slides.length / layout.perPage);
	return Array.from({ length: count }, (_, index) => {
		const start = index * layout.perPage;
		const sheet = { size, slides: slides.slice(start, start + layout.perPage) };
		return { ...sheet, draw: (canvas) => drawHandout(canvas, sheet, look, layout) };
	});
}
