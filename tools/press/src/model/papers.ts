/** The width and height of each paper upright, in points. */
export const PAPERS = {
	Letter: [612, 792],
	Legal: [612, 1008],
	Executive: [522, 756],
	A3: [841.9, 1190.6],
	A4: [595.3, 841.9],
	A5: [419.5, 595.3],
	"JIS B4": [728.5, 1031.8],
	"JIS B5": [515.9, 728.5],
} as const;

/** The papers that pages can be set up on. */
export const PAGE_PAPERS = ["Letter", "A4", "Legal", "A3", "JIS B4", "JIS B5"] as const;

export type PagePaper = (typeof PAGE_PAPERS)[number];

/** How far a length may be from a paper's and still count as that one, since other editors round lengths their own way. */
const NEAR = 0.5;

interface Size {
	readonly width: number;
	readonly height: number;
}

/** The width and height of a paper that stands or lies. */
export function paperFor(paper: PagePaper, isLandscape: boolean): Size {
	const [short, long] = PAPERS[paper];
	return isLandscape ? { width: long, height: short } : { width: short, height: long };
}

/** The paper that has a width and height as it stands or lies, or undefined for a size of the user's own. */
export function paperNamed({ width, height }: Size, isLandscape: boolean): PagePaper | undefined {
	return PAGE_PAPERS.find((each) => {
		const paper = paperFor(each, isLandscape);
		return Math.abs(width - paper.width) <= NEAR && Math.abs(height - paper.height) <= NEAR;
	});
}
