import { brightnessOf, withBrightness } from "./named-colour.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	isSameElement,
	type XmlElement,
} from "./xml.ts";

/** How much of the way to white the lighter end of a light variation is, and to black the darker end of a dark one. */
const LIGHTER = 0.6;
const DARKER = 0.5;

/** What spreads a gradient from the middle of a shape. */
function centrePath(): XmlElement {
	const middle = { l: 50_000, t: 50_000, r: 50_000, b: 50_000 };
	return element("a:path", { path: "circle" }, [element("a:fillToRect", middle)]);
}

/** The a:lin of a gradient at an angle in degrees clockwise from left to right. */
export function linearElement(angle: number): XmlElement {
	return element("a:lin", { ang: Math.round(angle * 60_000), scaled: 1 });
}

/** The directions that the Gradient menu offers, in rows, by the names that commands take. An angle of null spreads from the centre. */
export const GRADIENT_VARIATIONS = {
	"Linear Diagonal - Top Left to Bottom Right": 45,
	"Linear Down": 90,
	"Linear Diagonal - Top Right to Bottom Left": 135,
	"Linear Right": 0,
	"From Centre": null,
	"Linear Left": 180,
	"Linear Diagonal - Bottom Left to Top Right": 315,
	"Linear Up": 270,
	"Linear Diagonal - Bottom Right to Top Left": 225,
} as const satisfies Readonly<Record<string, number | null>>;

export type GradientVariation = keyof typeof GRADIENT_VARIATIONS;

export const VARIATION_NAMES = Object.keys(GRADIENT_VARIATIONS) as readonly GradientVariation[];

/** A stop of a gradient, at a share of 100 percent. */
export function stopElement(position: number, colour: XmlElement): XmlElement {
	return element("a:gs", { pos: Math.round(position * 1000) }, [colour]);
}

/** An a:gradFill with its stops, and the a:lin or a:path that they run along with what goes with that. */
export function gradientElement(
	stops: readonly XmlElement[],
	run: readonly XmlElement[],
): XmlElement {
	return element("a:gradFill", { rotWithShape: 1 }, [element("a:gsLst", {}, stops), ...run]);
}

/** A colour moved a share of the way towards white. */
function lighter(colour: XmlElement): XmlElement {
	const now = brightnessOf(colour) ?? 0;
	const next = now < 0 ? now + 100 * LIGHTER : now + (100 - now) * LIGHTER;
	return withBrightness(colour, Math.round(next));
}

/** A colour moved a share of the way towards black. */
function darker(colour: XmlElement): XmlElement {
	const now = brightnessOf(colour) ?? 0;
	const next = now > 0 ? now - 100 * DARKER : now - (100 + now) * DARKER;
	return withBrightness(colour, Math.round(next));
}

/** The stops of a variation of a colour: from a tint to the colour, or from the colour to a shade. */
function variationStops(colour: XmlElement, isDark: boolean): XmlElement[] {
	const [first, last] = isDark ? [colour, darker(colour)] : [lighter(colour), colour];
	return [stopElement(0, first), stopElement(100, last)];
}

/** A gradient of one colour in one of the menu's directions. */
export function gradientVariation(
	colour: XmlElement,
	variation: GradientVariation,
	isDark: boolean,
): XmlElement {
	const angle = GRADIENT_VARIATIONS[variation];
	const run = angle === null ? centrePath() : linearElement(angle);
	return gradientElement(variationStops(colour, isDark), [run]);
}

/** The colour that a gradient is a variation of, or its first one for any other gradient. */
export function gradientBase(gradient: XmlElement): XmlElement | undefined {
	const stops = childrenNamed(findChild(gradient, "a:gsLst"), "a:gs");
	const colours = stops.flatMap((stop) => childElements(stop).slice(0, 1));
	const isVariationOf = (colour: XmlElement) =>
		[false, true].some((isDark) => {
			const varied = variationStops(colour, isDark);
			return (
				varied.length === stops.length &&
				varied.every((stop, index) => {
					const own = stops[index];
					return own !== undefined && isSameElement(stop, own);
				})
			);
		});
	return colours.find(isVariationOf) ?? colours[0];
}
