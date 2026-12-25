import { moved, scaled } from "./matrix.ts";
import type { Sheet, SheetSize } from "./pdf-sheet.ts";

/** The sizes of paper that pages can be scaled to, upright, in points. */
const SIZES = {
	A3: { width: 841.89, height: 1190.55 },
	A4: { width: 595.28, height: 841.89 },
	A5: { width: 419.53, height: 595.28 },
	Letter: { width: 612, height: 792 },
	Legal: { width: 612, height: 1008 },
	Executive: { width: 522, height: 756 },
} as const;

/** The paper that pages go on: none leaves each its own size. */
export const PAPERS = ["none", "A3", "A4", "A5", "Letter", "Legal", "Executive"] as const;
export type Paper = (typeof PAPERS)[number];

/** A paper's size, turned as a page is. */
function turnedAs({ width, height }: SheetSize, paper: Exclude<Paper, "none">): SheetSize {
	const size = SIZES[paper];
	return width > height ? { width: size.height, height: size.width } : size;
}

/** A page as large as fits on a paper, in the middle of it. */
export function onPaper(sheet: Sheet, paper: Paper): Sheet {
	if (paper === "none") return sheet;
	const { width, height } = sheet.size;
	const size = turnedAs(sheet.size, paper);
	const scale = Math.min(size.width / width, size.height / height);
	return {
		...sheet,
		size,
		draw: (canvas) =>
			canvas.apart(async () => {
				canvas.transform(
					moved((size.width - width * scale) / 2, (size.height - height * scale) / 2),
				);
				canvas.transform(scaled(scale));
				await sheet.draw(canvas);
			}),
	};
}
