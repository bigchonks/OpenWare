import { type BackgroundMark, MARK_ELEMENTS, WHOLE_SIDE } from "./background-removal.ts";
import type { Drawing } from "./drawing.ts";
import {
	BACKGROUND_REMOVAL,
	extensionsOf,
	readLayer,
	withExtensions,
	withLayer,
} from "./image-effects.ts";
import { changeBlip } from "./plain-picture.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** The part of a picture that holds all that is kept of it, as shares of its sides. */
interface KeptPart {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** A picture with its background removed. */
interface CutOut {
	/** The id of the relationship to its image. */
	readonly id: string;
	readonly marks: readonly BackgroundMark[];
	readonly kept: KeptPart;
}

function units(share: number): number {
	return Math.round(share * WHOLE_SIDE);
}

function markElement({ mark, from, to }: BackgroundMark): XmlElement {
	return element(MARK_ELEMENTS[mark], {
		x1: units(from.across),
		y1: units(from.down),
		x2: units(to.across),
		y2: units(to.down),
	});
}

/** The effect that tells how a background was removed, the marks of what is kept before the others as the schema has them. */
function removalElement({ marks, kept }: CutOut): XmlElement {
	const { left, top, right, bottom } = kept;
	const sides = { t: units(top), b: units(bottom), l: units(left), r: units(right) };
	const ofKind = (kind: BackgroundMark["mark"]) => marks.filter(({ mark }) => mark === kind);
	const elements = [...ofKind("keep"), ...ofKind("remove")].map(markElement);
	return element(BACKGROUND_REMOVAL, sides, elements);
}

function withEmbedded(blip: XmlElement, id: string | undefined): XmlElement {
	const attributes = id === undefined ? blip.attributes : { ...blip.attributes, "r:embed": id };
	return { ...blip, attributes };
}

/** An a:blip that shows its own image alone, without the SVG picture that programs draw in place of it. */
function withoutVector(blip: XmlElement): XmlElement {
	const others = extensionsOf(blip).filter((each) => findChild(each, "asvg:svgBlip") === undefined);
	return withExtensions(blip, others);
}

/** The element that draws a picture, showing it without its background. Its image as it was stays in the file beside that. */
export function withoutBackground(
	own: XmlElement,
	{ look, removal }: Pick<Drawing, "look" | "removal">,
	cutOut: CutOut,
): XmlElement {
	return changeBlip(own, (blip) => {
		const layer = readLayer(blip);
		// Effects that the image shows already are part of it from now on.
		const before = look.hasEffects ? [] : layer.effects;
		const others = before.filter(({ name }) => name !== BACKGROUND_REMOVAL);
		return withLayer(withEmbedded(withoutVector(blip), cutOut.id), {
			original: removal === null ? blip.attributes["r:embed"] : layer.original,
			effects: [removalElement(cutOut), ...others],
		});
	});
}

/** The element that draws a picture, showing its background again where that was removed. */
export function withWholeBackground(
	own: XmlElement,
	{ removal }: Pick<Drawing, "removal">,
): XmlElement {
	if (removal === null) return own;
	return changeBlip(own, (blip) => {
		const { original, effects } = readLayer(blip);
		const others = effects.filter(({ name }) => name !== BACKGROUND_REMOVAL);
		return withLayer(withEmbedded(blip, original), { original, effects: others });
	});
}
