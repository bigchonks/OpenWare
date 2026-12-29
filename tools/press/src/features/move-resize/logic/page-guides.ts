/** What a stretch of a page covers, in points from the page's corner. */
interface Bounds {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** A page that has guides. */
interface GuidedPage {
	readonly width: number;
	readonly height: number;
	readonly margins: {
		readonly left: number;
		readonly right: number;
		readonly top: number;
		readonly bottom: number;
	};
	readonly body: {
		readonly lines: readonly {
			readonly top: number;
			readonly box: { readonly line: { readonly start: number } };
		}[];
	};
}

/** Which guides a page has. */
interface GuideChoices {
	/** Those at the page's edges and in its middle. */
	readonly page: boolean;
	readonly margins: boolean;
	/** Those at the tops of paragraphs. */
	readonly paragraphs: boolean;
	/** The objects whose edges and middles are guides. */
	readonly objects: readonly Bounds[];
}

/** The guides that objects snap to across a page and down it, in points. */
export interface PageGuides {
	readonly across: readonly number[];
	readonly down: readonly number[];
}

/** The two ends of a stretch and its middle. */
function thirds(start: number, length: number): number[] {
	return [start, start + length / 2, start + length];
}

/** The guides of a page that are chosen. */
export function pageGuides(
	{ width, height, margins, body }: GuidedPage,
	{ page, margins: hasMargins, paragraphs, objects }: GuideChoices,
): PageGuides {
	const starts = paragraphs ? body.lines.filter(({ box }) => box.line.start === 0) : [];
	return {
		across: [
			...(page ? thirds(0, width) : []),
			...(hasMargins ? [margins.left, width - margins.right] : []),
			...objects.flatMap((other) => thirds(other.left, other.width)),
		],
		down: [
			...(page ? thirds(0, height) : []),
			...(hasMargins ? [margins.top, height - margins.bottom] : []),
			...objects.flatMap((other) => thirds(other.top, other.height)),
			...starts.map(({ top }) => top),
		],
	};
}
