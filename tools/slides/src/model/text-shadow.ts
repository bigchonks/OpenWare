import type { SlidesColour } from "@openware/tool-sdk/headless";
import { colourInside, type DrawingContext } from "./colour.ts";
import { pointsOf } from "./units.ts";
import { findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** A shadow behind text. Lengths are points. */
export interface TextShadow {
	/** How far it lies to the right of the text, and below it. */
	readonly across: number;
	readonly down: number;
	readonly blur: number;
	readonly colour: SlidesColour;
}

/** The outer shadow among the effects of an a:effectLst, or null for text without one. */
export function readTextShadow(effects: XmlElement, context: DrawingContext): TextShadow | null {
	const shadow = findChild(effects, "a:outerShdw");
	const colour = colourInside(shadow, context);
	if (colour === undefined) return null;
	const distance = pointsOf(numberAttribute(shadow, "dist", 0));
	const angle = (numberAttribute(shadow, "dir", 0) / 60_000) * (Math.PI / 180);
	return {
		across: distance * Math.cos(angle),
		down: distance * Math.sin(angle),
		blur: pointsOf(numberAttribute(shadow, "blurRad", 0)),
		colour,
	};
}
