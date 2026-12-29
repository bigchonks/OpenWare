import {
	BACKGROUND_REMOVAL,
	IMAGE_EFFECTS,
	readEffects,
	readLayer,
	withEffects,
} from "./image-effects.ts";
import { presetGeometry } from "./inline-picture.ts";
import { cropAttributes, type PictureCrop } from "./picture-crop.ts";
import { changeInside } from "./with-nodes.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	withChildren,
	type XmlElement,
} from "./xml.ts";

type ElementChange = (own: XmlElement) => XmlElement;

/** Changes the pic:pic that an element is, or that a w:drawing holds. */
function changePicture(own: XmlElement, change: ElementChange): XmlElement {
	if (own.name === "pic:pic") return change(own);
	return changeInside(own, (child) => changePicture(child, change));
}

/** A pic:pic with its image changed: its pic:blipFill. */
function changeImage(picture: XmlElement, change: ElementChange): XmlElement {
	return changeInside(picture, (part) => (part.name === "pic:blipFill" ? change(part) : part));
}

/** The element that draws a picture, with the a:blip of its image changed. */
export function changeBlip(own: XmlElement, change: ElementChange): XmlElement {
	return changePicture(own, (picture) =>
		changeImage(picture, (fill) =>
			changeInside(fill, (part) => (part.name === "a:blip" ? change(part) : part)),
		),
	);
}

/** The image of a picture without anything that changes how it looks. */
function plainBlip(blip: XmlElement): XmlElement {
	const extensions = childrenNamed(findChild(blip, "a:extLst"), "a:ext").filter(
		(each) => findChild(each, IMAGE_EFFECTS) === undefined,
	);
	return withChildren(blip, extensions.length === 0 ? [] : [element("a:extLst", {}, extensions)]);
}

/** A pic:spPr with no more than where the picture lies, and a rectangle as its outline. */
function plainProperties(properties: XmlElement): XmlElement {
	const { bwMode: _, ...attributes } = properties.attributes;
	const children = [...childrenNamed(properties, "a:xfrm"), presetGeometry("rect")];
	return { ...properties, attributes, children };
}

/** The element that draws a picture, without its corrections, colour, transparency, artistic effect, style, border, fill and effects. */
export function plainPicture(own: XmlElement): XmlElement {
	return changePicture(changeBlip(own, plainBlip), (picture) =>
		changeInside(picture, (part) => (part.name === "pic:spPr" ? plainProperties(part) : part)),
	);
}

function withoutCrop(fill: XmlElement): XmlElement {
	return withChildren(
		fill,
		childElements(fill).filter(({ name }) => name !== "a:srcRect"),
	);
}

/** The element that draws a picture, showing the whole of its image. */
export function uncroppedPicture(own: XmlElement): XmlElement {
	return changePicture(own, (picture) => changeImage(picture, withoutCrop));
}

/** An element with one of its parts put after those that come first in it. */
function withPart(own: XmlElement, part: XmlElement, comesFirst: (name: string) => boolean) {
	const parts = childElements(own);
	const first = parts.filter(({ name }) => comesFirst(name));
	return withChildren(own, [...first, part, ...parts.filter(({ name }) => !comesFirst(name))]);
}

/** The element that draws a picture, showing what a crop leaves of its image. */
export function croppedPicture(own: XmlElement, crop: PictureCrop): XmlElement {
	const rect = element("a:srcRect", cropAttributes(crop));
	const whole = uncroppedPicture(own);
	if (Object.keys(rect.attributes).length === 0) return whole;
	return changePicture(whole, (picture) =>
		changeImage(picture, (fill) => withPart(fill, rect, (name) => name === "a:blip")),
	);
}

/** What tells the outline of an object. */
const GEOMETRIES: ReadonlySet<string> = new Set(["a:prstGeom", "a:custGeom"]);

/** The element that draws a picture, in the outline of a preset shape. */
export function shapedPicture(own: XmlElement, preset: string): XmlElement {
	const shaped = (properties: XmlElement) => {
		const others = childElements(properties).filter(({ name }) => !GEOMETRIES.has(name));
		const shapeless = withChildren(properties, others);
		return withPart(shapeless, presetGeometry(preset), (name) => name === "a:xfrm");
	};
	return changePicture(own, (picture) =>
		changeInside(picture, (part) => (part.name === "pic:spPr" ? shaped(part) : part)),
	);
}

/** The element that draws a picture, showing the whole image of another a:blip with the changes to how the last one looked. */
export function withImage(own: XmlElement, blip: XmlElement): XmlElement {
	return changeBlip(uncroppedPicture(own), (before) => {
		const changes = childElements(before).filter(({ name }) => name !== "a:extLst");
		const shown = withChildren(blip, [...changes, ...blip.children]);
		const effects = readLayer(before).effects.filter(({ name }) => name !== BACKGROUND_REMOVAL);
		const layer = { original: shown.attributes["r:embed"], effects };
		return withEffects(shown, readEffects(before), layer);
	});
}
