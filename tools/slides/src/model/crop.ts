import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** How much of a picture is cut off at each side, as shares of its width and height; below 0 where its frame reaches past it. */
export interface Crop {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

const WHOLE: Crop = { left: 0, top: 0, right: 0, bottom: 0 };

/** The units of a share in files, a thousandth of a percent. */
const UNITS = 100_000;

/** The crop that a picture's p:blipFill gives it. One that leaves nothing of the picture is none. */
export function readCrop(fill: XmlElement | undefined): Crop {
	const cut = findChild(fill, "a:srcRect");
	if (cut === undefined) return WHOLE;
	const share = (name: string) => numberAttribute(cut, name, 0) / UNITS;
	const crop = { left: share("l"), top: share("t"), right: share("r"), bottom: share("b") };
	return crop.left + crop.right < 1 && crop.top + crop.bottom < 1 ? crop : WHOLE;
}

/** The a:srcRect of a crop. Sides that nothing is cut off at are left out. */
export function cropElement({ left, top, right, bottom }: Crop): XmlElement {
	const units = (share: number) => Math.round(share * UNITS) || undefined;
	return element("a:srcRect", {
		l: units(left),
		t: units(top),
		r: units(right),
		b: units(bottom),
	});
}
