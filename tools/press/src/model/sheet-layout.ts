import { PAPERS } from "./papers.ts";

/** How many pages one sheet may hold. */
export const PER_SHEET = [1, 2, 4, 6, 8, 16] as const;

/** The papers that sheets are scaled to, or none for sheets of the pages' own size. */
export const SHEET_PAPERS = [
	...(["none", "A3", "A4", "A5"] as const),
	...(["Letter", "Legal", "Executive"] as const),
] as const;

/** How pages are put on sheets. */
export interface SheetSettings {
	readonly perSheet: number;
	readonly paper: (typeof SHEET_PAPERS)[number];
}

interface Size {
	readonly width: number;
	readonly height: number;
}

/** A sheet, and where each of its pages stands on it, in points from its top-left corner. */
interface Sheet extends Size {
	readonly places: readonly {
		readonly left: number;
		readonly top: number;
		readonly scale: number;
	}[];
}

/** A sheet that is cut into equal cells, one for each page. */
interface Grid extends Size {
	readonly across: number;
	readonly down: number;
}

function scaleIn(page: Size, { width, height, across, down }: Grid): number {
	return Math.min(width / across / page.width, height / down / page.height);
}

/** The ways of cutting a sheet of a size into `count` cells, upright and on its side. */
function gridsOf({ width, height }: Size, count: number): Grid[] {
	const [short, long] = [Math.min(width, height), Math.max(width, height)];
	const columns = Array.from({ length: count }, (_, index) => index + 1);
	return [
		{ width: short, height: long },
		{ width: long, height: short },
	].flatMap((size) =>
		columns
			.filter((across) => count % across === 0)
			.map((across) => ({ ...size, across, down: count / across })),
	);
}

/** Lays out as many pages as one sheet holds, or fewer on the last one, in rows from the top. The sheet stands or lies as draws its first page the largest. */
export function layOutSheet(pages: readonly Size[], { perSheet, paper }: SheetSettings): Sheet {
	const [first = { width: 1, height: 1 }] = pages;
	const { width, height } = first;
	if (perSheet === 1 && paper === "none") {
		return { width, height, places: [{ left: 0, top: 0, scale: 1 }] };
	}
	const [short, long] = paper === "none" ? [width, height] : PAPERS[paper];
	const [upright, ...others] = gridsOf({ width: short, height: long }, perSheet);
	const start = upright ?? { width, height, across: 1, down: 1 };
	const grid = others.reduce(
		(best, each) => (scaleIn(first, each) > scaleIn(first, best) + 1e-6 ? each : best),
		start,
	);
	return placeInGrid(pages, grid);
}

/** Lays pages out in the cells of a sheet, in rows from the top, each as large as its cell has room for. */
function placeInGrid(pages: readonly Size[], grid: Grid): Sheet {
	const cell = { width: grid.width / grid.across, height: grid.height / grid.down };
	const places = pages.map((page, at) => {
		const scale = scaleIn(page, grid);
		return {
			left: (at % grid.across) * cell.width + (cell.width - page.width * scale) / 2,
			top: Math.floor(at / grid.across) * cell.height + (cell.height - page.height * scale) / 2,
			scale,
		};
	});
	return { width: grid.width, height: grid.height, places };
}

/** Lays out two pages on the sheet that they are halves of, beside each other or one below the other, or on other paper. */
export function layOutPair(
	pages: readonly Size[],
	paper: SheetSettings["paper"],
	isBeside: boolean,
): Sheet {
	if (paper !== "none") return layOutSheet(pages, { perSheet: 2, paper });
	const [{ width, height } = { width: 1, height: 1 }] = pages;
	return placeInGrid(
		pages,
		isBeside
			? { width: width * 2, height, across: 2, down: 1 }
			: { width, height: height * 2, across: 1, down: 2 },
	);
}
