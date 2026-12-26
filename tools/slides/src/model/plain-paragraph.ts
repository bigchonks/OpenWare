import type { SlidesColour } from "@openware/tool-sdk/headless";
import { USUAL_TAB } from "./tab-stops.ts";
import { type Spacing, USUAL_LETTERS } from "./text.ts";
import type { LayoutParagraph, LayoutText } from "./text-layout.ts";

/** How a paragraph that Slides writes itself looks. Lengths are points. */
interface PlainStyle {
	readonly size: number;
	readonly isBold?: boolean;
	readonly colour?: string;
	/** Its number, in the room of `hanging` before the text. */
	readonly label?: string;
	readonly hanging?: number;
	readonly marginLeft?: number;
	readonly spaceBefore?: number;
	readonly align?: "l" | "ctr";
}

/** The font of the text that Slides writes itself. */
const FONT = "Inter";
const BLACK = "#000000";

function plainColour(hex: string): SlidesColour {
	return { hex, theme: null, transparency: 0 };
}

function points(value: number): Spacing {
	return { unit: "points", value };
}

/** A paragraph of a page that Slides writes itself, such as the outline's. */
export function plainParagraph(text: string, style: PlainStyle): LayoutParagraph {
	const { size, isBold = false, colour = BLACK, label = "", hanging = 0, marginLeft = 0 } = style;
	const end = {
		font: FONT,
		size,
		bold: isBold,
		italic: false,
		...USUAL_LETTERS,
		underline: "none",
		underlineColour: null,
		strike: "noStrike",
		colour: plainColour(colour),
		highlight: null,
		shadow: null,
	};
	return {
		runs: [{ ...end, text, link: null }],
		end,
		label,
		bullet: {
			mark: undefined,
			font: null,
			colour: null,
			size: { unit: "percent", value: 100 },
			image: null,
		},
		align: style.align ?? "l",
		isRightToLeft: false,
		marginLeft: marginLeft + hanging,
		indent: -hanging,
		lineSpacing: { unit: "lines", value: 1 },
		spaceBefore: points(style.spaceBefore ?? 0),
		spaceAfter: points(0),
		tabs: { stops: [], every: USUAL_TAB },
	};
}

/** Paragraphs that Slides writes itself as a text to lay out. */
export function ownText(paragraphs: readonly LayoutParagraph[]): LayoutText {
	return { paragraphs, wraps: true, isCentred: false, direction: "horz", scale: 1 };
}
