import { pictureFill } from "./drawn-shape.ts";
import { placeholderMark } from "./placeholder.ts";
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

/** An a:blip's extensions but for the effects on its image. */
function plainExtensions(blip: XmlElement): XmlElement[] {
	const kept = childrenNamed(findChild(blip, "a:extLst"), "a:ext").filter(
		(each) => findChild(each, IMAGE_EFFECTS) === undefined,
	);
	return kept.length === 0 ? [] : [element("a:extLst", {}, kept)];
}

/** The image of a picture as it is, without anything that changes how it looks. */
function plainBlip(blip: XmlElement): XmlElement {
	return withChildren(blip, plainExtensions(blip));
}

/** A picture's p:spPr with no more than where it lies. One that is no placeholder is a rectangle again. */
function plainProperties(properties: XmlElement, isPlaceholder: boolean): XmlElement {
	const outline = element("a:prstGeom", { prst: "rect" }, [element("a:avLst")]);
	return withChildren(properties, [
		...childrenNamed(properties, "a:xfrm"),
		...(isPlaceholder ? [] : [outline]),
	]);
}

/** A picture's element showing its whole image. */
export function uncropped(picture: XmlElement): XmlElement {
	const parts = childElements(picture).map((part) =>
		part.name === "p:blipFill"
			? withChildren(
					part,
					childElements(part).filter(({ name }) => name !== "a:srcRect"),
				)
			: part,
	);
	return withChildren(picture, parts);
}

/** A picture's element without its corrections, colour, transparency, artistic effect, style, border and effects. */
export function plainPicture(picture: XmlElement): XmlElement {
	const isPlaceholder = placeholderMark(picture) !== undefined;
	const plain: Readonly<Record<string, (part: XmlElement) => XmlElement[]>> = {
		"p:blipFill": (part) => [
			withChildren(
				part,
				childElements(part).map((each) => (each.name === "a:blip" ? plainBlip(each) : each)),
			),
		],
		"p:spPr": (part) => [plainProperties(part, isPlaceholder)],
		"p:style": () => [],
	};
	const parts = childElements(picture).flatMap((part) => plain[part.name]?.(part) ?? [part]);
	return withChildren(picture, parts);
}

/** A picture's element showing the whole image of another a:blip, with the changes to how the last one looked. */
export function withImage(picture: XmlElement, blip: XmlElement): XmlElement {
	const last = findChild(picture, "p:blipFill/a:blip");
	const changes = childElements(last).filter(({ name }) => name !== "a:extLst");
	const image = withChildren(blip, [...changes, ...blip.children]);
	const parts = childElements(picture).map((part) =>
		part.name === "p:blipFill" ? { ...pictureFill(image), attributes: part.attributes } : part,
	);
	return withChildren(picture, parts);
}
