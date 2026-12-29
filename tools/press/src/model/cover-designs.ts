import { t } from "../text.ts";
import type { Prompt } from "./header-designs.ts";
import { ownEntry } from "./own-entry.ts";
import type { ShapePaint } from "./shape-paint.ts";

/** The parts of a cover page that are there to be filled in. */
export type CoverField = Exclude<Prompt, "text">;

/** A paragraph of a cover page. */
export interface CoverText {
	readonly field: CoverField;
	/** Its size in points. */
	readonly size: number;
	/** How far it is below what comes before it, or below the top margin, in points. */
	readonly above: number;
	/** Its colour as text.font-colour takes it. */
	readonly colour: string;
	readonly bold?: boolean;
	readonly italic?: boolean;
	readonly align: "left" | "center" | "right";
	/** The lines drawn above and below it, their width in points. */
	readonly rule?: {
		readonly sides: readonly ("top" | "bottom")[];
		readonly width: number;
		readonly colour: string;
	};
}

export interface PageSize {
	readonly width: number;
	readonly height: number;
}

/** Where a shape is on a page, in points from its top left corner. */
export interface CoverArea extends PageSize {
	readonly left: number;
	readonly top: number;
}

/** The shape behind the text of a cover page. */
export interface CoverShape extends ShapePaint {
	readonly id: "rectangle" | "right-triangle";
	/** Whether it is mirrored left to right. */
	readonly isMirrored?: boolean;
	/** Where it is on a page of a size. */
	areaOn(page: PageSize): CoverArea;
}

/** A cover page that Press offers. */
export interface CoverDesign {
	/** What the gallery calls it. */
	name(): string;
	readonly shape?: CoverShape;
	readonly texts: readonly CoverText[];
}

const PLAIN = { colour: "Text 1", align: "left", above: 0 } as const;
const CENTRED = { ...PLAIN, align: "center" } as const;
const ON_FILL = { ...PLAIN, colour: "Background 1" } as const;

/** How far apart texts are of which a design does not tell it, in points. */
const APART = { subtitle: 8, date: 4 };

/** How far the outline of Frame is inside the edges of the page, in points. */
const FRAME_INSET = 36;

const ACCENT_1 = { fill: { scheme: "accent1" }, line: null } as const;

/** The designs in the order of the gallery, by the names that the command takes. */
const DESIGNS: Readonly<Record<string, CoverDesign>> = {
	"Margin Bar": {
		name: () => t("cover-pages.margin-bar"),
		shape: {
			...ACCENT_1,
			id: "rectangle",
			areaOn: ({ height }) => ({ left: 0, top: 0, width: 36, height }),
		},
		texts: [
			{ ...PLAIN, field: "title", size: 40, above: 200 },
			{ ...PLAIN, field: "subtitle", size: 16, above: APART.subtitle, colour: "Text 2" },
			{ ...PLAIN, field: "author", size: 12, above: 24 },
			{ ...PLAIN, field: "date", size: 12, above: APART.date },
		],
	},
	"Full Page": {
		name: () => t("cover-pages.full-page"),
		shape: {
			...ACCENT_1,
			id: "rectangle",
			areaOn: ({ width, height }) => ({ left: 0, top: 0, width, height }),
		},
		texts: [
			{ ...ON_FILL, field: "title", size: 48, above: 260, bold: true },
			{ ...ON_FILL, field: "subtitle", size: 18, above: APART.subtitle },
			{ ...ON_FILL, field: "author", size: 12, above: 36 },
			{ ...ON_FILL, field: "date", size: 12, above: APART.date },
		],
	},
	Headline: {
		name: () => t("cover-pages.headline"),
		shape: {
			fill: { scheme: "accent2" },
			line: null,
			id: "rectangle",
			areaOn: ({ width }) => ({ left: 0, top: 0, width, height: 180 }),
		},
		texts: [
			{ ...PLAIN, field: "title", size: 44, above: 150, bold: true },
			{ ...PLAIN, field: "subtitle", size: 16, above: APART.subtitle, colour: "Accent 2" },
			{ ...PLAIN, field: "author", size: 12, above: 200, align: "right" },
			{ ...PLAIN, field: "date", size: 12, above: APART.date, align: "right" },
		],
	},
	Centred: {
		name: () => t("cover-pages.centred"),
		texts: [
			{
				...{ ...CENTRED, field: "title", size: 36, above: 220 },
				rule: { sides: ["top", "bottom"], width: 1, colour: "Accent 1" },
			},
			{ ...CENTRED, field: "subtitle", size: 16, above: APART.subtitle, italic: true },
			{ ...CENTRED, field: "author", size: 12, above: 120, colour: "Text 2" },
			{ ...CENTRED, field: "date", size: 12, above: APART.date, colour: "Text 2" },
		],
	},
	Split: {
		name: () => t("cover-pages.split"),
		shape: {
			...ACCENT_1,
			id: "rectangle",
			areaOn: ({ width, height }) => ({ left: 0, top: 0, width, height: height / 2 }),
		},
		texts: [
			{ ...ON_FILL, field: "title", size: 40, above: 180, bold: true },
			{ ...ON_FILL, field: "subtitle", size: 18, above: APART.subtitle },
			{ ...PLAIN, field: "author", size: 14, above: 200 },
			{ ...PLAIN, field: "date", size: 14, above: APART.date },
		],
	},
	Frame: {
		name: () => t("cover-pages.frame"),
		shape: {
			fill: null,
			line: { colour: { scheme: "accent1" }, width: 3 },
			id: "rectangle",
			areaOn: ({ width, height }) => ({
				left: FRAME_INSET,
				top: FRAME_INSET,
				width: Math.max(1, width - 2 * FRAME_INSET),
				height: Math.max(1, height - 2 * FRAME_INSET),
			}),
		},
		texts: [
			{ ...CENTRED, field: "title", size: 38, above: 240, colour: "Accent 1" },
			{ ...CENTRED, field: "subtitle", size: 16, above: APART.subtitle },
			{ ...CENTRED, field: "author", size: 12, above: 160 },
			{ ...CENTRED, field: "date", size: 12, above: APART.date },
		],
	},
	Corner: {
		name: () => t("cover-pages.corner"),
		shape: {
			...ACCENT_1,
			id: "right-triangle",
			isMirrored: true,
			areaOn: ({ width, height }) => ({
				left: width / 2,
				top: height / 2,
				width: width / 2,
				height: height / 2,
			}),
		},
		texts: [
			{ ...PLAIN, field: "title", size: 44, above: 60, bold: true, colour: "Text 2" },
			{ ...PLAIN, field: "subtitle", size: 16, above: APART.subtitle },
			{ ...PLAIN, field: "author", size: 12, above: 24 },
			{ ...PLAIN, field: "date", size: 12, above: APART.date },
		],
	},
	Ruled: {
		name: () => t("cover-pages.ruled"),
		texts: [
			{
				...{ ...PLAIN, field: "date", size: 12, colour: "Text 2" },
				rule: { sides: ["bottom"], width: 0.5, colour: "Text 1" },
			},
			{ ...PLAIN, field: "title", size: 40, above: 180 },
			{ ...PLAIN, field: "subtitle", size: 18, above: APART.subtitle, colour: "Accent 1" },
			{
				...{ ...PLAIN, field: "author", size: 12, above: 24 },
				rule: { sides: ["top"], width: 0.5, colour: "Text 1" },
			},
		],
	},
};

/** The names that the command takes, in the order of the gallery, each with its design. */
export const COVER_DESIGNS = Object.entries(DESIGNS);

/** The design with a name. Throws when there is none. */
export function coverDesign(name: string): CoverDesign {
	const design = ownEntry(DESIGNS, name);
	if (design === undefined) throw new Error(t("problem.no-cover-page", { name }));
	return design;
}
