import { cropElement } from "./crop.ts";
import { pictureFill } from "./drawn-shape.ts";
import { fitToPlace } from "./fit-to-place.ts";
import type { DrawnObject } from "./objects.ts";
import type { PixelSize } from "./picture-size.ts";
import { identityOf, placeholderMark } from "./placeholder.ts";
import { promptOf } from "./prompt.ts";
import { propertiesOf } from "./read-transform.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** A picture to put in a placeholder. */
interface PlacedPicture {
	readonly name: string;
	readonly blip: XmlElement;
	/** Its own size, which gives its shape. */
	readonly size: PixelSize;
}

/** Whether an object is an empty placeholder that takes a picture: one for content or for a picture. */
export function takesPicture(object: DrawnObject): boolean {
	return promptOf(object) !== null && ["obj", "pic"].includes(object.placeholder ?? "");
}

/** The a:srcRect that cuts off what a picture has more of than a frame that it fills, on both sides alike. */
function fillingCrop(size: PixelSize, frame: PixelSize): XmlElement {
	const shape = size.width / size.height / (frame.width / (frame.height || 1) || 1);
	const across = Math.max(0, (1 - 1 / shape) / 2);
	const down = Math.max(0, (1 - shape) / 2);
	return cropElement({ left: across, right: across, top: down, bottom: down });
}

/** The p:pic that takes the place of an empty placeholder: a picture placeholder it fills, cropped, and a content placeholder it fits inside. */
export function pictureInPlace(
	place: DrawnObject,
	{ name, blip, size }: PlacedPicture,
): XmlElement {
	const { source } = place;
	const id = findChild(identityOf(source), "p:cNvPr")?.attributes.id;
	const mark = placeholderMark(source);
	const isFilled = place.placeholder === "pic";
	const picture = element("p:pic", {}, [
		element("p:nvPicPr", {}, [
			element("p:cNvPr", { id, name }),
			element("p:cNvPicPr", {}, [element("a:picLocks", { noGrp: 1, noChangeAspect: 1 })]),
			element("p:nvPr", {}, mark === undefined ? [] : [mark]),
		]),
		pictureFill(blip, isFilled ? fillingCrop(size, place) : undefined),
		propertiesOf(source) ?? element("p:spPr"),
	]);
	return isFilled ? picture : fitToPlace({ ...place, ...size, source: picture }, place);
}
