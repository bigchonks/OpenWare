import { t } from "../text.ts";
import { colourInside, type DrawingContext } from "./colour.ts";
import { hexOf, hslOf, rgbFromHsl, rgbOf } from "./colour-maths.ts";
import { namedColour, STANDARD_COLOURS, THEME_COLOURS } from "./named-colour.ts";
import { element } from "./xml.ts";

/** A colour a colour menu offers. */
export interface PaletteColour {
	/** As commands take it, such as Accent 1, Lighter 40%. */
	readonly name: string;
	/** Its name in the interface's language. */
	readonly label: string;
	readonly hex: string;
}

interface Variation {
	readonly kind: "Lighter" | "Darker";
	readonly percent: number;
}

const lighter = (percent: number): Variation => ({ kind: "Lighter", percent });
const darker = (percent: number): Variation => ({ kind: "Darker", percent });

/** The five variations of a theme colour, from the lightest, which depend on how light it is itself. */
function variationsOf(hex: string): Variation[] {
	const [, , luminance] = hslOf(rgbOf(hex));
	if (luminance === 0) return [50, 35, 25, 15, 5].map(lighter);
	if (luminance === 1) return [5, 15, 25, 35, 50].map(darker);
	if (luminance < 0.2) return [90, 75, 50, 25, 10].map(lighter);
	if (luminance > 0.8) return [10, 25, 50, 75, 90].map(darker);
	return [lighter(80), lighter(60), lighter(40), darker(25), darker(50)];
}

/** The colour that a name commands take shows on a slide drawn against `context`; black for no colour. */
export function shownColour(name: string, context: DrawingContext): string {
	const colour = namedColour(name);
	const holder = element("a:solidFill", {}, colour === undefined ? [] : [colour]);
	return colourInside(holder, context)?.hex ?? "#000000";
}

/** A theme colour and its five variations. */
function themeColumn(name: keyof typeof THEME_COLOURS, context: DrawingContext): PaletteColour[] {
	const label = t(THEME_COLOURS[name].label);
	const hex = shownColour(name, context);
	const variations = variationsOf(hex).map(({ kind, percent }) => {
		const varied = `${name}, ${kind} ${percent}%`;
		const key = kind === "Lighter" ? "colour.lighter" : "colour.darker";
		return {
			name: varied,
			label: t(key, { name: label, percent }),
			hex: shownColour(varied, context),
		};
	});
	return [{ name, label, hex }, ...variations];
}

/** The theme colours of a slide as colour menus show them, in rows: the colours, then their variations below them. */
export function themePalette(context: DrawingContext): PaletteColour[][] {
	const names = Object.keys(THEME_COLOURS) as (keyof typeof THEME_COLOURS)[];
	const columns = names.map((name) => themeColumn(name, context));
	const rows = columns[0]?.length ?? 0;
	return Array.from({ length: rows }, (_, row) => columns.flatMap((column) => column[row] ?? []));
}

export function standardPalette(): PaletteColour[] {
	return Object.entries(STANDARD_COLOURS).map(([name, { hex, label }]) => ({
		name,
		label: t(label),
		hex,
	}));
}

/** How many rings of colours lie around the honeycomb's white middle. */
const RINGS = 6;
/** The luminance of each ring, from the middle out: paler inside, and dark at the edge. */
const RING_LUMINANCE = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.35];
const GREYS = 14;

/** The colour of a honeycomb's cell, given in axial coordinates from the middle. Its hue is its direction. */
function cellColour(across: number, down: number): string {
	const ring = Math.max(Math.abs(across), Math.abs(down), Math.abs(across + down));
	const angle = Math.atan2((down * Math.sqrt(3)) / 2, across + down / 2);
	const hue = ((angle * 180) / Math.PI + 360) % 360;
	return hexOf(rgbFromHsl([hue, 1, RING_LUMINANCE[ring] ?? 0]));
}

/** The colours of the Colours dialog's Standard tab, in the rows of a honeycomb. */
export function honeycombPalette(): string[][] {
	return Array.from({ length: 2 * RINGS + 1 }, (_, row) => {
		const down = row - RINGS;
		const first = Math.max(-RINGS, -RINGS - down);
		const count = 2 * RINGS + 1 - Math.abs(down);
		return Array.from({ length: count }, (_, cell) => cellColour(first + cell, down));
	});
}

/** A row of greys, from a light one to black. */
export function greyPalette(): string[] {
	return Array.from({ length: GREYS }, (_, step) => {
		const share = 1 - (step + 1) / GREYS;
		return hexOf([share, share, share]);
	});
}
