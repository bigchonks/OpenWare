import { type ImageEffects, readEffects, readLayer, withEffects } from "./image-effects.ts";
import type { PictureLook } from "./picture-look.ts";
import { changeBlip } from "./plain-picture.ts";
import { RECOLOUR_ELEMENTS } from "./recolours.ts";
import { childElements, element, withChildren, type XmlElement } from "./xml.ts";

const CLEAR_COLOUR = "a:clrChange";
const OPACITY = "a:alphaModFix";

/** The units of a percent in a file. */
const PERCENT = 1000;

/** Where an element of an a:blip stands among the others, as they change its image one after another. */
function rankOf({ name }: XmlElement): number {
	const ranks = [CLEAR_COLOUR, "recolour", "other", OPACITY, "a:extLst"];
	const rank = ranks.indexOf(RECOLOUR_ELEMENTS.includes(name) ? "recolour" : name);
	return rank < 0 ? ranks.indexOf("other") : rank;
}

/** The element that draws a picture, with what changes its image in place of the elements with some names. */
function replaced(
	own: XmlElement,
	names: readonly string[],
	added: XmlElement | undefined,
): XmlElement {
	return changeBlip(own, (blip) => {
		const kept = childElements(blip).filter(({ name }) => !names.includes(name));
		const all = added === undefined ? kept : [...kept, added];
		return withChildren(
			blip,
			all.toSorted((one, other) => rankOf(one) - rankOf(other)),
		);
	});
}

/** The element that draws a picture, with some of its effects changed. An image that shows its effects already gets them on top. */
export function effectsChanged(
	own: XmlElement,
	changes: Partial<ImageEffects>,
	{ hasEffects }: Pick<PictureLook, "hasEffects">,
): XmlElement {
	return changeBlip(own, (blip) => {
		const layer = readLayer(blip);
		const original = hasEffects ? blip.attributes["r:embed"] : layer.original;
		return withEffects(blip, { ...readEffects(blip), ...changes }, { ...layer, original });
	});
}

/** The element that draws a picture, recoloured by an element of its a:blip, or in its own colours. */
export function recoloured(own: XmlElement, recolour: XmlElement | undefined): XmlElement {
	return replaced(own, RECOLOUR_ELEMENTS, recolour);
}

/** The element that draws a picture, with a transparency in percent. */
export function madeTransparent(own: XmlElement, transparency: number): XmlElement {
	const amt = Math.round((100 - transparency) * PERCENT);
	return replaced(own, [OPACITY], transparency === 0 ? undefined : element(OPACITY, { amt }));
}

/** The element that draws a picture, with the colour #RRGGBB transparent wherever its image has it. */
export function withClearColour(own: XmlElement, colour: string): XmlElement {
	const val = colour.slice(1);
	const change = element(CLEAR_COLOUR, {}, [
		element("a:clrFrom", {}, [element("a:srgbClr", { val })]),
		element("a:clrTo", {}, [element("a:srgbClr", { val }, [element("a:alpha", { val: 0 })])]),
	]);
	return replaced(own, [CLEAR_COLOUR], change);
}
