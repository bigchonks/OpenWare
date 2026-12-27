import { bevelProfile } from "./bevel-presets.ts";
import { pointsOf } from "./units.ts";
import { numberAttribute, type XmlElement } from "./xml.ts";

/** The bevel along the edges of an object's front, in points. */
export interface Bevel {
	readonly width: number;
	readonly height: number;
	/** How high it stands from the outline in, at even steps, as shares of its height. */
	readonly profile: readonly number[];
}

/** How wide and how high a bevel is that gives no size, in EMU. */
const USUAL_BEVEL = 76_200;

/** The bevel that a shape's a:bevelT or a cell's a:bevel gives, or null for none. */
export function readBevel(bevel: XmlElement | undefined): Bevel | null {
	if (bevel === undefined) return null;
	const side = (name: string) => pointsOf(Math.max(0, numberAttribute(bevel, name, USUAL_BEVEL)));
	const [width, height] = [side("w"), side("h")];
	if (width === 0 || height === 0) return null;
	return { width, height, profile: bevelProfile(bevel.attributes.prst) };
}
