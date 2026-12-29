import { t } from "../text.ts";
import { ownEntry } from "./own-entry.ts";
import type { RunLook } from "./run-look.ts";
import type { ShapeColour, ShapePaint } from "./shape-paint.ts";

/** How the sample text of a design looks, as Normal text but for what is given. */
interface SampleLook extends RunLook {
	readonly isCentred?: boolean;
	/** Whether its paragraph has a line at its left. */
	readonly hasBar?: boolean;
}

/** A ready-made text box, as Insert > Text Box offers it. */
export interface TextBoxDesign extends ShapePaint {
	/** Its name in the menu. */
	readonly name: () => string;
	/** Where it is across the room between the margins, and the share of that it takes; for a side panel, across the page. */
	readonly at: "left" | "center" | "right";
	readonly share: number;
	/** Whether it goes down the whole side of the page. */
	readonly isPanel?: boolean;
	readonly wrapping: "square" | "top-and-bottom";
	/** The a:prstGeom's prst of its shape. */
	readonly preset: "rect" | "roundRect";
	/** How far the text stays from every side, in points, or undefined for the usual margins. */
	readonly margin?: number;
	readonly text: SampleLook;
}

const PLAIN = { preset: "rect", fill: null, line: null } as const;
const LIGHTER: ShapeColour = { scheme: "accent1", keeps: 20, adds: 80 };
const DARKER: ShapeColour = { scheme: "accent1", keeps: 75 };

/** The designs in the order of the menu, by the names that the command takes. */
const DESIGNS: Readonly<Record<string, TextBoxDesign>> = {
	"Simple Text Box": {
		...{ ...PLAIN, at: "center", share: 0.4, wrapping: "square" },
		name: () => t("text-boxes.simple"),
		fill: { scheme: "bg1" },
		line: { colour: { scheme: "tx1" }, width: 0.75 },
		text: {},
	},
	"Plain Quote": {
		...{ ...PLAIN, at: "center", share: 0.6, wrapping: "top-and-bottom" },
		name: () => t("text-boxes.plain-quote"),
		text: { size: 16, colour: "Accent 1", italic: true, isCentred: true },
	},
	"Bar Quote": {
		...{ ...PLAIN, at: "right", share: 0.4, wrapping: "square" },
		name: () => t("text-boxes.bar-quote"),
		text: { size: 14, colour: "Text 2", hasBar: true },
	},
	"Banner Quote": {
		...{ ...PLAIN, at: "center", share: 1, wrapping: "top-and-bottom" },
		name: () => t("text-boxes.banner-quote"),
		fill: { scheme: "accent1" },
		margin: 14.4,
		text: { size: 18, colour: "Background 1", bold: true, isCentred: true },
	},
	"Tinted Note": {
		...{ ...PLAIN, at: "left", share: 0.4, wrapping: "square" },
		name: () => t("text-boxes.tinted-note"),
		fill: LIGHTER,
		margin: 10.8,
		text: { size: 11, colour: "Text 1" },
	},
	"Outlined Note": {
		...{ at: "right", share: 0.4, wrapping: "square", preset: "roundRect" },
		name: () => t("text-boxes.outlined-note"),
		fill: { scheme: "bg1" },
		line: { colour: { scheme: "accent2" }, width: 1.5 },
		margin: 10.8,
		text: { size: 11, colour: "Text 1" },
	},
	"Side Panel (Left)": {
		...{ ...PLAIN, at: "left", share: 0.3, isPanel: true, wrapping: "square" },
		name: () => t("text-boxes.side-left"),
		fill: DARKER,
		margin: 21.6,
		text: { size: 14, colour: "Background 1" },
	},
	"Side Panel (Right)": {
		...{ ...PLAIN, at: "right", share: 0.3, isPanel: true, wrapping: "square" },
		name: () => t("text-boxes.side-right"),
		fill: LIGHTER,
		margin: 21.6,
		text: { size: 14, colour: "Text 1" },
	},
};

/** The names that the command takes, in the order of the menu, each with its design. */
export const TEXT_BOX_DESIGNS = Object.entries(DESIGNS);

/** The design with a name. Throws when there is none. */
export function textBoxDesign(name: string): TextBoxDesign {
	const design = ownEntry(DESIGNS, name);
	if (design === undefined) throw new Error(t("problem.no-text-box-design", { name }));
	return design;
}
