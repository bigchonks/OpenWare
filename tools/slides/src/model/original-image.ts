import { currentSlide } from "./document.ts";
import { originalImageId } from "./image-effects.ts";
import { storedImage } from "./stored-image.ts";
import { findChild, replaceElement, withAttribute, type XmlElement } from "./xml.ts";

/** A picture's element showing its image as it was before the effects on it, where the file keeps one that Slides reads. Without one it goes on with the image it has. */
export function withOriginalImage(picture: XmlElement): XmlElement {
	const blip = findChild(picture, "p:blipFill/a:blip");
	const original = originalImageId(blip);
	const path = currentSlide()?.colours.images.get(original ?? "");
	if (blip === undefined || original === undefined || path === undefined) return picture;
	if (storedImage(path) === undefined) return picture;
	return replaceElement(picture, blip, withAttribute(blip, "r:embed", original));
}
