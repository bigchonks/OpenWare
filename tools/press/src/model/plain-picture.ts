import { plainOutline } from "./inline-picture.ts";
import { changeInside } from "./with-nodes.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** What an a:blip's extension holds the corrections and artistic effects of its image in. */
const IMAGE_EFFECTS = "a14:imgProps";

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
	const children = [...childrenNamed(properties, "a:xfrm"), plainOutline()];
	return { ...properties, attributes, children };
}

/** The element that draws a picture, without its corrections, colour, transparency, artistic effect, style, border, fill and effects. */
export function plainPicture(own: XmlElement): XmlElement {
	return changePicture(own, (picture) => {
		const plain = changeImage(picture, (fill) =>
			changeInside(fill, (part) => (part.name === "a:blip" ? plainBlip(part) : part)),
		);
		return changeInside(plain, (part) => (part.name === "pic:spPr" ? plainProperties(part) : part));
	});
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

/** The element that draws a picture, showing the whole image of another a:blip with the changes to how the last one looked. */
export function withImage(own: XmlElement, blip: XmlElement): XmlElement {
	const shown = ({ children }: XmlElement) =>
		withChildren(blip, [
			...children.filter((each) => typeof each !== "string" && each.name !== "a:extLst"),
			...blip.children,
		]);
	return changePicture(own, (picture) =>
		changeImage(picture, (fill) =>
			changeInside(withoutCrop(fill), (part) => (part.name === "a:blip" ? shown(part) : part)),
		),
	);
}
