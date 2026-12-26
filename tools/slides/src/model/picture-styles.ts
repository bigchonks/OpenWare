import type { t } from "../text.ts";
import { bevelElement } from "./bevel-presets.ts";
import { cameraElement } from "./camera-presets.ts";
import { presetElement } from "./effect-galleries.ts";
import { pictureLook } from "./picture-look.ts";
import { REFLECTION_PRESETS } from "./reflection-presets.ts";
import { schemeColour } from "./shape-style.ts";
import { emuOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

/** A style of the Picture Styles gallery. */
export interface PictureStyle {
	/** As commands take it, such as White Frame. */
	readonly name: string;
	readonly label: Parameters<typeof t>[0];
	/** A p:spPr that holds the shape, the border and the effects of a picture in the style. */
	readonly look: XmlElement;
}

/** What a style gives a picture. Left out, it has no border, effect, bevel or 3-D rotation. */
interface StyleParts {
	/** The name of its preset geometry. */
	readonly shape: string;
	readonly border?: XmlElement;
	readonly effect?: XmlElement | undefined;
	readonly bevel?: XmlElement;
	readonly camera?: XmlElement;
}

interface FrameShadow {
	/** How opaque it is, as a share of 100 percent. */
	readonly opacity: number;
	/** In points. */
	readonly blur: number;
	readonly distance: number;
	/** The way it falls, in degrees, and the point of the picture it is scaled about. */
	readonly angle: number;
	readonly anchor: string;
}

const WHITE = element("a:srgbClr", { val: "FFFFFF" });
const BLACK = element("a:srgbClr", { val: "000000" });
const GREY = element("a:srgbClr", { val: "808080" });

const NO_BORDER = element("a:ln", {}, [element("a:noFill")]);

/** A solid border with sharp corners, `width` points wide. */
function border(colour: XmlElement, width: number, compound?: string): XmlElement {
	return element("a:ln", { w: emuOf(width), cmpd: compound }, [
		element("a:solidFill", {}, [colour]),
		element("a:prstDash", { val: "solid" }),
		element("a:miter", { lim: 800_000 }),
	]);
}

function shadow({ opacity, blur, distance, angle, anchor }: FrameShadow): XmlElement {
	const attributes = {
		blurRad: emuOf(blur),
		dist: emuOf(distance),
		dir: angle * 60_000,
		algn: anchor,
		rotWithShape: 0,
	};
	const colour = element("a:srgbClr", { val: "000000" }, [
		element("a:alpha", { val: opacity * 1000 }),
	]);
	return element("a:outerShdw", attributes, [colour]);
}

const SOFT_SHADOW = shadow({ opacity: 40, blur: 4, distance: 2, angle: 90, anchor: "t" });
const DEEP_SHADOW = shadow({ opacity: 50, blur: 12, distance: 6, angle: 45, anchor: "tl" });
const CENTRE_SHADOW = shadow({ opacity: 50, blur: 16, distance: 0, angle: 0, anchor: "ctr" });
const SOFT_EDGES = element("a:softEdge", { rad: emuOf(10) });
const REFLECTION = presetElement(REFLECTION_PRESETS, "Tight Reflection: Touching");
const ROUND_BEVEL = bevelElement("Round");

const WHITE_BORDER = border(WHITE, 6);
const BLACK_BORDER = border(BLACK, 6);

function style(
	name: string,
	label: PictureStyle["label"],
	{ shape, border: line = NO_BORDER, effect, bevel, camera }: StyleParts,
): PictureStyle {
	const outline = element("a:prstGeom", { prst: shape }, [element("a:avLst")]);
	const effects = element("a:effectLst", {}, effect === undefined ? [] : [effect]);
	const look = pictureLook({ elements: [outline, line, effects], bevel, camera });
	return { name, label, look };
}

/** The gallery of picture styles, in rows. */
export const PICTURE_STYLES: readonly (readonly PictureStyle[])[] = [
	[
		style("White Frame", "picture-style.white-frame", {
			shape: "rect",
			border: WHITE_BORDER,
			effect: SOFT_SHADOW,
		}),
		style("Wide White Frame", "picture-style.wide-white-frame", {
			shape: "rect",
			border: border(WHITE, 12),
			effect: SOFT_SHADOW,
		}),
		style("Black Frame", "picture-style.black-frame", { shape: "rect", border: BLACK_BORDER }),
		style("Wide Black Frame", "picture-style.wide-black-frame", {
			shape: "rect",
			border: border(BLACK, 12),
		}),
		style("Double Black Frame", "picture-style.double-black-frame", {
			shape: "rect",
			border: border(BLACK, 6, "dbl"),
		}),
		style("Thin Frame", "picture-style.thin-frame", {
			shape: "rect",
			border: border(schemeColour("tx1"), 1),
		}),
	],
	[
		style("Grey Frame", "picture-style.grey-frame", {
			shape: "rect",
			border: border(GREY, 8),
			effect: SOFT_SHADOW,
		}),
		style("Drop Shadow", "picture-style.drop-shadow", { shape: "rect", effect: DEEP_SHADOW }),
		style("Centre Shadow", "picture-style.centre-shadow", {
			shape: "rect",
			effect: CENTRE_SHADOW,
		}),
		style("Soft Edges", "picture-style.soft-edges", { shape: "rect", effect: SOFT_EDGES }),
		style("Rounded", "picture-style.rounded", { shape: "roundRect" }),
		style("Rounded White Frame", "picture-style.rounded-white-frame", {
			shape: "roundRect",
			border: WHITE_BORDER,
			effect: SOFT_SHADOW,
		}),
	],
	[
		style("Rounded Shadow", "picture-style.rounded-shadow", {
			shape: "roundRect",
			effect: DEEP_SHADOW,
		}),
		style("Snipped White Frame", "picture-style.snipped-white-frame", {
			shape: "snip2DiagRect",
			border: WHITE_BORDER,
			effect: SOFT_SHADOW,
		}),
		style("Oval", "picture-style.oval", { shape: "ellipse" }),
		style("Oval Black Frame", "picture-style.oval-black-frame", {
			shape: "ellipse",
			border: BLACK_BORDER,
		}),
		style("Soft Oval", "picture-style.soft-oval", { shape: "ellipse", effect: SOFT_EDGES }),
		style("Reflected", "picture-style.reflected", { shape: "rect", effect: REFLECTION }),
	],
	[
		style("Reflected Rounded", "picture-style.reflected-rounded", {
			shape: "roundRect",
			effect: REFLECTION,
		}),
		style("Reflected White Frame", "picture-style.reflected-white-frame", {
			shape: "rect",
			border: WHITE_BORDER,
			effect: REFLECTION,
		}),
		style("Bevelled", "picture-style.bevelled", { shape: "rect", bevel: ROUND_BEVEL }),
		style("Bevelled Oval", "picture-style.bevelled-oval", {
			shape: "ellipse",
			effect: SOFT_SHADOW,
			bevel: ROUND_BEVEL,
		}),
		style("Perspective Left", "picture-style.perspective-left", {
			shape: "rect",
			border: WHITE_BORDER,
			effect: DEEP_SHADOW,
			camera: cameraElement("perspectiveLeft"),
		}),
		style("Perspective Right", "picture-style.perspective-right", {
			shape: "rect",
			border: WHITE_BORDER,
			effect: DEEP_SHADOW,
			camera: cameraElement("perspectiveRight"),
		}),
	],
];
