interface Area {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** A page of the picture that a dialog shows of how pages are set up, in points. */
export interface PreviewPage extends Area {
	/** Bars that stand for the lines of its text. */
	readonly lines: readonly Area[];
}

/** How a page is set up, in points. */
export interface PreviewSetup {
	readonly width: number;
	readonly height: number;
	readonly margins: Readonly<Record<"top" | "bottom" | "left" | "right", number>>;
	/** How many pages show, two where they face each other or share a sheet. */
	readonly count: 1 | 2;
	/** Whether two pages stand beside each other, and not one below the other. */
	readonly isBeside: boolean;
	/** Whether the left and right margins of the first of two pages trade sides. */
	readonly isMirrored: boolean;
	readonly alignment: "Top" | "Centre" | "Justified" | "Bottom";
}

/** How high a bar is, and how far one is from the next. */
const BAR = 20;
const PITCH = 46;

/** The share of a page's text that the picture fills, which leaves room to align it in. */
const FILLED = 0.55;

/** How wide each bar is in turn, as a share of the text. */
const WIDTHS = [1, 1, 0.6];

/** A length that can be drawn, whatever is typed so far. */
function drawable(length: number, least = 0): number {
	return Number.isFinite(length) ? Math.max(least, length) : least;
}

/** How far the first bar is from the top margin, and each bar from the next. */
function spread(alignment: PreviewSetup["alignment"], count: number, height: number) {
	const room = Math.max(0, height - (count - 1) * PITCH - BAR);
	if (alignment === "Justified") return { start: 0, pitch: PITCH + room / Math.max(1, count - 1) };
	const share = { Top: 0, Centre: 0.5, Bottom: 1 }[alignment];
	return { start: room * share, pitch: PITCH };
}

function linesIn(text: Area, alignment: PreviewSetup["alignment"]): Area[] {
	if (text.width <= 0 || text.height < BAR) return [];
	const count = Math.max(1, Math.floor((text.height * FILLED) / PITCH));
	const { start, pitch } = spread(alignment, count, text.height);
	return Array.from({ length: count }, (_, at) => ({
		left: text.left,
		top: text.top + start + at * pitch,
		width: text.width * (WIDTHS[at % WIDTHS.length] ?? 1),
		height: BAR,
	}));
}

/** The area between the margins of a page. */
function textOf(page: Area, margins: PreviewSetup["margins"]): Area {
	const [before, above] = [drawable(margins.left), drawable(margins.top)];
	return {
		left: page.left + before,
		top: page.top + above,
		width: page.width - before - drawable(margins.right),
		height: page.height - above - drawable(margins.bottom),
	};
}

/** The pages of the picture, the first at its top-left corner. */
export function previewPages(setup: PreviewSetup): PreviewPage[] {
	const width = drawable(setup.width, 1);
	const height = drawable(setup.height, 1);
	const { margins, count, isBeside, isMirrored, alignment } = setup;
	const [across, down] = isBeside ? [width, 0] : [0, height];
	const mirrored = { ...margins, left: margins.right, right: margins.left };
	return Array.from({ length: count }, (_, at) => {
		const page = { left: at * across, top: at * down, width, height };
		const text = textOf(page, isMirrored && at === 0 ? mirrored : margins);
		return { ...page, lines: linesIn(text, alignment) };
	});
}
