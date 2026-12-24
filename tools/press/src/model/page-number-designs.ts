import { t } from "../text.ts";
import type { DesignPiece, HeaderDesign } from "./header-designs.ts";

/** Where page numbers go, by the names that the command takes. */
export const NUMBER_POSITIONS = ["top", "bottom", "margins", "current"] as const;

export type NumberPosition = (typeof NUMBER_POSITIONS)[number];

type NumberPiece = Exclude<DesignPiece, { kind: "prompt" }>;

type NumberPart = Omit<HeaderDesign["parts"][number], "pieces"> & {
	readonly pieces: readonly NumberPiece[];
};

/** A page number that Press offers: a design of one part, with nothing to fill in. */
export interface PageNumberDesign extends HeaderDesign {
	readonly parts: readonly [NumberPart];
}

const PLAIN = { size: 11, colour: "text1" } as const;
const BOLD = { look: { bold: true } } as const;

const PAGE: NumberPiece = { kind: "field", code: "PAGE" };
const PAGES: NumberPiece = { kind: "field", code: "NUMPAGES" };
const SPACE: NumberPiece = { kind: "text", text: () => " " };
const BEFORE: NumberPiece = { kind: "text", text: () => t("headers.page-before") };
const BETWEEN: NumberPiece = { kind: "text", text: () => t("headers.page-between") };

/** The designs above the text of a header or footer. */
const EDGE_DESIGNS: Readonly<Record<string, PageNumberDesign>> = {
	"Number Left": {
		name: () => t("page-numbers.number-left"),
		look: PLAIN,
		parts: [{ at: "left", pieces: [PAGE] }],
	},
	"Number Centre": {
		name: () => t("page-numbers.number-centre"),
		look: PLAIN,
		parts: [{ at: "center", pieces: [PAGE] }],
	},
	"Number Right": {
		name: () => t("page-numbers.number-right"),
		look: PLAIN,
		parts: [{ at: "right", pieces: [PAGE] }],
	},
	"Page X of Y": {
		name: () => t("page-numbers.x-of-y"),
		look: PLAIN,
		parts: [{ at: "center", pieces: [BEFORE, PAGE, BETWEEN, PAGES] }],
	},
	"Bold X of Y": {
		name: () => t("page-numbers.bold-x-of-y"),
		look: PLAIN,
		parts: [
			{ at: "right", pieces: [BEFORE, { ...PAGE, ...BOLD }, BETWEEN, { ...PAGES, ...BOLD }] },
		],
	},
	"Accent Line": {
		name: () => t("page-numbers.accent-line"),
		look: { size: 11, colour: "accent1", bold: true },
		parts: [{ at: "right", pieces: [PAGE] }],
		line: { width: 1, colour: "accent1" },
	},
	"Accent Tile": {
		name: () => t("page-numbers.accent-tile"),
		look: { size: 11, colour: "background1", bold: true, shade: "accent1" },
		parts: [{ at: "center", pieces: [SPACE, PAGE, SPACE] }],
	},
};

const SIDE_LOOK = { size: 14, colour: "accent1" } as const;

/** The designs in a box beside the text of the page. */
const SIDE_DESIGNS: Readonly<Record<string, PageNumberDesign>> = {
	"Side Left": {
		name: () => t("page-numbers.side-left"),
		look: SIDE_LOOK,
		parts: [{ at: "left", pieces: [PAGE] }],
	},
	"Side Right": {
		name: () => t("page-numbers.side-right"),
		look: SIDE_LOOK,
		parts: [{ at: "right", pieces: [PAGE] }],
	},
};

/** The designs that go into the text and look as that does. */
const TEXT_DESIGNS: Readonly<Record<string, PageNumberDesign>> = {
	Number: {
		name: () => t("page-numbers.number"),
		look: PLAIN,
		parts: [{ at: "left", pieces: [PAGE] }],
	},
	"Page X of Y": {
		name: () => t("page-numbers.x-of-y"),
		look: PLAIN,
		parts: [{ at: "left", pieces: [BEFORE, PAGE, BETWEEN, PAGES] }],
	},
};

/** A place that page numbers go to. */
interface NumberPlace {
	/** What the menu calls it. */
	name(): string;
	/** What files call the gallery that its designs are from. */
	readonly gallery: string;
	/** Its designs by the names that the command takes, in the order of the gallery. */
	readonly designs: Readonly<Record<string, PageNumberDesign>>;
}

export const NUMBER_PLACES: Readonly<Record<NumberPosition, NumberPlace>> = {
	top: {
		name: () => t("page-numbers.top"),
		gallery: "Page Numbers (Top of Page)",
		designs: EDGE_DESIGNS,
	},
	bottom: {
		name: () => t("page-numbers.bottom"),
		gallery: "Page Numbers (Bottom of Page)",
		designs: EDGE_DESIGNS,
	},
	margins: {
		name: () => t("page-numbers.margins"),
		gallery: "Page Numbers (Margins)",
		designs: SIDE_DESIGNS,
	},
	current: {
		name: () => t("page-numbers.current"),
		gallery: "Page Numbers",
		designs: TEXT_DESIGNS,
	},
};
