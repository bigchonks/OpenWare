import { expect } from "vitest";
import type { Random } from "../seed.ts";
import { colourIn, type DrawingColour, type DrawingFill, fillIn } from "./drawing.ts";
import { expectNear } from "./session.ts";
import { find, findAll, numberAt, type XmlElement } from "./xml.ts";

// How the tests of the Office editors check a saved shape's fills and effects: attributes and theme
// colours within a tolerance, gradient stops, how light a colour is, and pictures' sizes.

/** Percentages, saved in thousandths, within 0.1 %. */
const SHARE = 100;

/** Expects `element`'s attribute `name` to be `expected` within `tolerance`; left out, it counts as `absent`, the schema's default, when one is given. */
export function expectAttribute(
	element: XmlElement | undefined,
	name: string,
	expected: number,
	options: { readonly tolerance?: number; readonly absent?: number } = {},
): void {
	expect(element, `the element holding ${name}`).toBeDefined();
	const value = numberAt(element, name) ?? options.absent;
	expectNear(value, expected, options.tolerance ?? 0, `${element?.name ?? "?"} ${name}`);
}

/** The colour an effect or other element holds as its first colour child. */
export function colourOf(element: XmlElement | undefined): DrawingColour | null {
	return colourIn(element);
}

/** Whether `colour` is black: srgbClr 000000, prstClr black or a system colour drawn 000000. */
export function isBlack(colour: DrawingColour | null): boolean {
	if (colour === null) return false;
	if (colour.kind === "preset") return colour.value === "black";
	return (colour.kind === "rgb" || colour.kind === "system") && colour.value === "000000";
}

/** Expects `element` to hold the theme colour `scheme`, such as accent2, with the modifiers `mods` among its own. */
export function expectScheme(
	element: XmlElement | undefined,
	scheme: string,
	mods: Readonly<Record<string, number>> = {},
): void {
	const colour = colourOf(element);
	expect(colour?.kind, `${element?.name ?? "?"}'s colour`).toBe("scheme");
	expect(colour?.value).toBe(scheme);
	for (const [mod, value] of Object.entries(mods)) {
		expectNear(colour?.mods[mod], value, SHARE, `${element?.name ?? "?"}'s ${mod}`);
	}
}

/** The colour an a:spDef, a:lnDef or a:txDef of the theme's object defaults fills with: its own solid fill, else its style's fill reference's. */
export function defaultFill(definition: XmlElement | undefined): DrawingColour | null {
	const own = fillIn(find(definition, "a:spPr"));
	if (own !== null) return own.colour;
	return colourIn(find(definition, "a:style/a:fillRef"));
}

/** The colour an element down `path` holds, such as a pattern fill's a:fgClr, or null when it has none. */
export function colourAt(element: XmlElement | undefined, path: string): DrawingColour | null {
	return colourIn(find(element, path));
}

/** A gradient fill's stops in order: each one's pos (0 to 100,000) and colour. */
export function gradientStops(
	fill: DrawingFill,
): { readonly position: number; readonly colour: DrawingColour | null }[] {
	return findAll(fill.xml, "a:gsLst/a:gs").map((stop) => ({
		position: numberAt(stop, "pos") ?? Number.NaN,
		colour: colourIn(stop),
	}));
}

/** The elements below `element` whose local name, without the prefix, is `local`, such as lineSketchStyleProps for ask:lineSketchStyleProps. */
export function byLocalName(element: XmlElement | undefined, local: string): XmlElement[] {
	if (element === undefined) return [];
	return element.children.flatMap((child) => [
		...(child.name.slice(child.name.indexOf(":") + 1) === local ? [child] : []),
		...byLocalName(child, local),
	]);
}

/** A PNG's pixel size from its IHDR chunk, or undefined for bytes that are not a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | undefined {
	const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
	if (bytes.length < 24 || signature.some((byte, index) => bytes[index] !== byte)) return undefined;
	const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	return { width: data.getUint32(16), height: data.getUint32(20) };
}

/** How light a colour of the theme is drawn, from 0 for black to 1 for white: its HSL lightness after tint, shade, lumMod and lumOff. */
export function lightness(colour: DrawingColour, themeHex: string): number {
	const channels = [0, 2, 4].map((at) => Number.parseInt(themeHex.slice(at, at + 2), 16) / 255);
	let light = (Math.max(...channels) + Math.min(...channels)) / 2;
	for (const [mod, value] of Object.entries(colour.mods)) {
		const share = value / 100_000;
		if (mod === "tint") light = light * share + (1 - share);
		if (mod === "shade" || mod === "lumMod") light *= share;
		if (mod === "lumOff") light += share;
	}
	return Math.min(1, Math.max(0, light));
}

/** A random colour as #RRGGBB. */
export function randomHex(values: Random): string {
	return `#${values.int(0, 0xffffff).toString(16).toUpperCase().padStart(6, "0")}`;
}

/** A dialog setting as a number, NaN when it is not one. */
export function numberIn(settings: Readonly<Record<string, unknown>>, name: string): number {
	const value = settings[name];
	return typeof value === "number" ? value : Number.NaN;
}
