import { BACKGROUND_REMOVAL, readLayer } from "./image-effects.ts";
import { childElements, numberAttribute, type XmlElement } from "./xml.ts";

/** A place in a picture, as shares of its width and height from its top-left corner. */
export interface PicturePlace {
	readonly across: number;
	readonly down: number;
}

/** A line drawn on a picture over what is to be kept or removed of it. */
export interface BackgroundMark {
	readonly mark: "keep" | "remove";
	readonly from: PicturePlace;
	readonly to: PicturePlace;
}

/** What was removed of a picture's background. */
export interface BackgroundRemoval {
	/** The path of the picture as it was with its background. */
	readonly original: string;
	/** The marks that were drawn for it. */
	readonly marks: readonly BackgroundMark[];
}

/** The element that stands for each kind of mark. */
export const MARK_ELEMENTS = {
	keep: "a14:foregroundMark",
	remove: "a14:backgroundMark",
} as const;

/** The units of the whole of a side in a file. */
export const WHOLE_SIDE = 100_000;

function readMark(own: XmlElement): BackgroundMark {
	const share = (name: string) => numberAttribute(own, name, 0) / WHOLE_SIDE;
	return {
		mark: own.name === MARK_ELEMENTS.keep ? "keep" : "remove",
		from: { across: share("x1"), down: share("y1") },
		to: { across: share("x2"), down: share("y2") },
	};
}

/**
 * What was removed of the background of an a:blip's image, or null where nothing was or the file
 * holds no picture of it as it was that Press reads, `images` being the paths of those by their ids.
 */
export function readBackgroundRemoval(
	blip: XmlElement | undefined,
	images: ReadonlyMap<string, string>,
): BackgroundRemoval | null {
	if (blip === undefined) return null;
	const layer = readLayer(blip);
	const removal = layer.effects.find(({ name }) => name === BACKGROUND_REMOVAL);
	const original = images.get(layer.original ?? "");
	const isApart = layer.original !== blip.attributes["r:embed"];
	if (removal === undefined || original === undefined || !isApart) return null;
	return { original, marks: childElements(removal).map(readMark) };
}
