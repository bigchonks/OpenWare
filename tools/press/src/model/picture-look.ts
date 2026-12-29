import { readBackgroundRemoval } from "./background-removal.ts";
import { colourInside, type DrawingContext } from "./drawing-colour.ts";
import { type ImageEffects, NO_EFFECTS, readEffects, showsEffects } from "./image-effects.ts";
import { RECOLOUR_ELEMENTS } from "./recolours.ts";
import type { Theme } from "./theme.ts";
import { childElements, findChild, numberAttribute, withChildren, type XmlElement } from "./xml.ts";

/** How a picture is recoloured, its colours as #RRGGBB and its other values as shares from 0 to 1. */
export type Recolour =
	| { readonly kind: "greyscale" }
	/** Black below a lightness, and white from there on. */
	| { readonly kind: "black-and-white"; readonly from: number }
	| { readonly kind: "light"; readonly brightness: number; readonly contrast: number }
	/** The shades from one colour to another. */
	| { readonly kind: "shades"; readonly dark: string; readonly light: string };

/** What changes how the image of a picture looks. */
export interface PictureLook {
	/** The effects that the pane shows. */
	readonly effects: ImageEffects;
	/** Whether the image has the effects already, and is drawn as it is. */
	readonly hasEffects: boolean;
	readonly recolour: Recolour | null;
	/** The colour of its own that is transparent, as #RRGGBB, or null for none. */
	readonly clearColour: string | null;
	/** In percent, from 0 for an opaque one. */
	readonly transparency: number;
}

/** The look of a picture that shows as its file has it. */
export const PLAIN_LOOK: PictureLook = {
	effects: NO_EFFECTS,
	hasEffects: false,
	recolour: null,
	clearColour: null,
	transparency: 0,
};

/** The units of the whole in a file. */
const WHOLE = 100_000;

function shareOf(own: XmlElement, name: string, usual: number): number {
	const share = numberAttribute(own, name, usual * WHOLE) / WHOLE;
	return Math.min(1, Math.max(-1, share));
}

const RECOLOUR_READERS: Readonly<
	Record<string, (own: XmlElement, context: DrawingContext) => Recolour>
> = {
	"a:grayscl": () => ({ kind: "greyscale" }),
	"a:biLevel": (own) => ({ kind: "black-and-white", from: shareOf(own, "thresh", 0.5) }),
	"a:lum": (own) => ({
		kind: "light",
		brightness: shareOf(own, "bright", 0),
		contrast: shareOf(own, "contrast", 0),
	}),
	"a:duotone": (own, context) => {
		const [dark, light] = childElements(own).map(
			(colour) => colourInside(withChildren(own, [colour]), context)?.hex,
		);
		return { kind: "shades", dark: dark ?? "#000000", light: light ?? "#FFFFFF" };
	},
};

/** What drawings are read against that belong to no part: the usual names of the theme's colours. */
function contextWith(theme: Theme): DrawingContext {
	const map = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" };
	return { theme, map, images: new Map(), links: new Map() };
}

function readRecolour(own: XmlElement | undefined, context: DrawingContext): Recolour | null {
	return (own && RECOLOUR_READERS[own.name]?.(own, context)) ?? null;
}

/** How a picture is recoloured by an element of its a:blip, or null for none, in the colours of a theme. */
export function recolourIn(own: XmlElement | undefined, theme: Theme): Recolour | null {
	return readRecolour(own, contextWith(theme));
}

/** The a:blip of a picture's own element. */
export function blipOf(graphic: XmlElement): XmlElement | undefined {
	return findChild(graphic, "pic:blipFill/a:blip");
}

/** The element of an a:blip that recolours its image, the first where there are more. */
export function recolourOf(blip: XmlElement | undefined): XmlElement | undefined {
	return childElements(blip).find(({ name }) => RECOLOUR_ELEMENTS.includes(name));
}

/** The look of the picture that a pic:pic draws, which is plain for other elements. */
export function readPictureLook(graphic: XmlElement, context: DrawingContext): PictureLook {
	const blip = blipOf(graphic);
	if (blip === undefined || blip.children.length === 0) return PLAIN_LOOK;
	const opacity = numberAttribute(findChild(blip, "a:alphaModFix"), "amt", WHOLE) / WHOLE;
	return {
		effects: readEffects(blip),
		hasEffects: showsEffects(blip) && readBackgroundRemoval(blip, context.images) === null,
		recolour: readRecolour(recolourOf(blip), context),
		clearColour: colourInside(findChild(blip, "a:clrChange/a:clrFrom"), context)?.hex ?? null,
		transparency: Math.round((1 - Math.min(1, Math.max(0, opacity))) * WHOLE) / 1000,
	};
}
