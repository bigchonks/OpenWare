import type { SlidesColour } from "@openware/tool-sdk/headless";
import { colourInside, type DrawingContext } from "./colour.ts";
import { themeFormat } from "./fill.ts";
import { propertiesOf } from "./read-transform.ts";
import { pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** A shadow behind an object, or inside its edges. Lengths are points, and angles degrees clockwise from the right. */
export interface Shadow {
	readonly isInner: boolean;
	readonly colour: SlidesColour;
	readonly blur: number;
	readonly distance: number;
	readonly angle: number;
	/** How large it is beside the object, below 0 for one that is turned over. */
	readonly scaleX: number;
	readonly scaleY: number;
	/** How far it leans, in degrees. */
	readonly skewX: number;
	readonly skewY: number;
	/** The point of the object's frame that it is scaled about, as algn names it, such as tl. */
	readonly anchor: string;
	/** Whether it turns with the object. */
	readonly turns: boolean;
}

/** An object's reflection below it. Lengths are points, and opacities and shares go from 0 to 1. */
export interface Reflection {
	readonly blur: number;
	readonly distance: number;
	/** How opaque it is where it starts and where it ends. */
	readonly startOpacity: number;
	readonly endOpacity: number;
	/** How much of the object it reflects. */
	readonly share: number;
	readonly turns: boolean;
}

/** A glow around an object. */
export interface Glow {
	readonly colour: SlidesColour;
	readonly radius: number;
}

/** The effects an object is drawn with. */
export interface DrawnEffects {
	/** The a:effectLst they were read from, the object's own or that of its style or of a placeholder it follows. */
	readonly list: XmlElement | undefined;
	readonly shadow: Shadow | null;
	readonly reflection: Reflection | null;
	readonly glow: Glow | null;
	/** How wide a band along its edges fades out, in points; 0 for sharp edges. */
	readonly softEdge: number;
}

const DEGREE = 60_000;

/** A length that an attribute gives, in points. */
function lengthOf(effect: XmlElement, name: string): number {
	return pointsOf(numberAttribute(effect, name, 0));
}

/** A share that an attribute gives in 100,000ths, from 0 to 1. */
function shareOf(effect: XmlElement, name: string, usual: number): number {
	return numberAttribute(effect, name, usual * 100_000) / 100_000;
}

function readShadow(list: XmlElement, context: DrawingContext): Shadow | null {
	const effect = findChild(list, "a:outerShdw") ?? findChild(list, "a:innerShdw");
	const colour = colourInside(effect, context);
	if (effect === undefined || colour === undefined) return null;
	return {
		isInner: effect.name === "a:innerShdw",
		colour,
		blur: lengthOf(effect, "blurRad"),
		distance: lengthOf(effect, "dist"),
		angle: numberAttribute(effect, "dir", 0) / DEGREE,
		scaleX: shareOf(effect, "sx", 1),
		scaleY: shareOf(effect, "sy", 1),
		skewX: numberAttribute(effect, "kx", 0) / DEGREE,
		skewY: numberAttribute(effect, "ky", 0) / DEGREE,
		anchor: effect.attributes.algn ?? "b",
		turns: booleanAttribute(effect, "rotWithShape") ?? true,
	};
}

function readReflection(list: XmlElement): Reflection | null {
	const effect = findChild(list, "a:reflection");
	if (effect === undefined) return null;
	return {
		blur: lengthOf(effect, "blurRad"),
		distance: lengthOf(effect, "dist"),
		startOpacity: shareOf(effect, "stA", 1),
		endOpacity: shareOf(effect, "endA", 0),
		share: shareOf(effect, "endPos", 1),
		turns: booleanAttribute(effect, "rotWithShape") ?? true,
	};
}

function readGlow(list: XmlElement, context: DrawingContext): Glow | null {
	const effect = findChild(list, "a:glow");
	const colour = colourInside(effect, context);
	if (effect === undefined || colour === undefined) return null;
	return { colour, radius: lengthOf(effect, "rad") };
}

/** The effects that an a:effectLst gives; none without one. */
export function readEffects(list: XmlElement | undefined, context: DrawingContext): DrawnEffects {
	if (list === undefined) {
		return { list, shadow: null, reflection: null, glow: null, softEdge: 0 };
	}
	const softEdge = findChild(list, "a:softEdge");
	return {
		list,
		shadow: readShadow(list, context),
		reflection: readReflection(list),
		glow: readGlow(list, context),
		softEdge: softEdge === undefined ? 0 : lengthOf(softEdge, "rad"),
	};
}

/** An effect of a theme with the colour that a style passes on, `passed`, in place of phClr. */
function withPassedColour(effect: XmlElement, passed: XmlElement): XmlElement {
	if (effect.name === "a:schemeClr" && effect.attributes.val === "phClr") {
		return withChildren(passed, [...passed.children, ...effect.children]);
	}
	return withChildren(
		effect,
		childElements(effect).map((child) => withPassedColour(child, passed)),
	);
}

/** The effects of the theme that a shape's style names, in the style's colour. */
function styleEffects(
	shape: XmlElement | undefined,
	context: DrawingContext,
): XmlElement | undefined {
	const reference = findChild(shape, "p:style/a:effectRef");
	const index = numberAttribute(reference, "idx", 0);
	const format = themeFormat(context.theme, "a:effectStyleLst", index);
	const list = findChild(format, "a:effectLst");
	const [passed] = childElements(reference);
	return list === undefined || passed === undefined ? list : withPassedColour(list, passed);
}

/** The effects of an object: its own, those of its style, or those of a placeholder it follows. `followed` holds the object's element, then those of the placeholders. */
export function effectsOfObject(
	followed: readonly XmlElement[],
	context: DrawingContext,
): DrawnEffects {
	const [own, ...inherited] = followed.map((shape) =>
		findChild(propertiesOf(shape), "a:effectLst"),
	);
	const usual = inherited.find((list) => list !== undefined);
	return readEffects(own ?? styleEffects(followed[0], context) ?? usual, context);
}
