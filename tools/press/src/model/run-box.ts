import { NO_SHADING } from "./box-elements.ts";
import type { BoxChange, BoxLook, BoxSide, SideLine } from "./box-sides.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import type { TextFormatting } from "./text-formatting.ts";
import type { TextLook } from "./text-look.ts";
import { element, type XmlElement } from "./xml.ts";

const BORDER = "w:bdr";
const SHADING = "w:shd";

/** Text has one border, all round it. */
const AROUND = ["top", "bottom", "left", "right"] as const satisfies readonly BoxSide[];

/** What is drawn round and behind text. */
export function runBox({ border, shading }: TextLook): BoxLook {
	return { sides: new Map(AROUND.map((side) => [side, border])), shading };
}

function withBorder(
	{ own, styled }: TextFormatting,
	sides: ReadonlyMap<BoxSide, SideLine | null>,
): XmlElement {
	const line = AROUND.map((side) => sides.get(side)).find((each) => each);
	if (line) return withProperty(own, element(BORDER, { ...line, "w:space": 0 }));
	if (styled.border === null) return withoutProperties(own, BORDER);
	return withProperty(own, element(BORDER, { "w:val": "none" }));
}

function withShading({ own, styled }: TextFormatting, shading: XmlElement | null): XmlElement {
	if (shading !== null) return withProperty(own, shading);
	if (styled.shading === null) return withoutProperties(own, SHADING);
	return withProperty(own, NO_SHADING);
}

/** Text's own properties, a w:rPr, with what is drawn round and behind it changed. A border on any side goes all round. */
export function withRunBox(formatting: TextFormatting, { sides, shading }: BoxChange): XmlElement {
	const own = sides === undefined ? formatting.own : withBorder(formatting, sides);
	return shading === undefined ? own : withShading({ ...formatting, own }, shading);
}
