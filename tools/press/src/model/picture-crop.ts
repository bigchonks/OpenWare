import { findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** The shares of a picture that are cut off at its sides, below 0 where its frame goes on past it. */
export interface PictureCrop {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** Where a whole picture stands, measured from the corner of the frame that it is cropped to, in points. */
export interface PictureBox {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** The size of a frame, in points. */
interface FrameSize {
	readonly width: number;
	readonly height: number;
}

/** The units that an a:srcRect counts in a whole picture. */
const UNITS = 100_000;

/** The most that a file may cut off a side or add to it, in pictures. */
const MOST_SHARE = 10_000;

function shareOf(crop: XmlElement | undefined, side: string): number {
	const share = numberAttribute(crop, side, 0) / UNITS;
	return Math.max(-MOST_SHARE, Math.min(MOST_SHARE, share));
}

/** What is cut off at both ends of an axis. Ends that leave nothing count as none. */
function readEnds(crop: XmlElement | undefined, start: string, end: string): [number, number] {
	const ends: [number, number] = [shareOf(crop, start), shareOf(crop, end)];
	return ends[0] + ends[1] < 1 ? ends : [0, 0];
}

/** The crop of the picture that a pic:pic draws, which is none for other elements. */
export function readCrop(graphic: XmlElement): PictureCrop {
	const crop = findChild(graphic, "pic:blipFill/a:srcRect");
	const [left, right] = readEnds(crop, "l", "r");
	const [top, bottom] = readEnds(crop, "t", "b");
	return { left, top, right, bottom };
}

/** The attributes of the a:srcRect of a crop, without those of the sides that it leaves as they are. */
export function cropAttributes({ left, top, right, bottom }: PictureCrop) {
	const units = (share: number) => Math.round(share * UNITS) || undefined;
	return { l: units(left), t: units(top), r: units(right), b: units(bottom) };
}

/** Where the whole of the picture that an object shows stands, before the object is mirrored. */
export function pictureBox({
	crop,
	width,
	height,
}: FrameSize & { readonly crop: PictureCrop }): PictureBox {
	const across = width / (1 - crop.left - crop.right);
	const down = height / (1 - crop.top - crop.bottom);
	return { left: -crop.left * across, top: -crop.top * down, width: across, height: down };
}

/** What is cut off at the ends of an axis of a picture `length` long, which starts at `start` in a frame. */
function cutEnds(start: number, length: number, frame: number): [number, number] {
	return length > 0 ? [-start / length, (start + length - frame) / length] : [0, 0];
}

/** The crop that has a frame show a picture standing in it as `box` tells. */
export function cropTo({ left, top, width, height }: PictureBox, frame: FrameSize): PictureCrop {
	const [start, end] = cutEnds(left, width, frame.width);
	const [above, below] = cutEnds(top, height, frame.height);
	return { left: start, top: above, right: end, bottom: below };
}

/** A picture in its frame once both are mirrored as an object is. */
export function mirroredBox(
	box: PictureBox,
	{ width, height, flipH, flipV }: FrameSize & { readonly flipH: boolean; readonly flipV: boolean },
): PictureBox {
	return {
		...box,
		left: flipH ? width - box.left - box.width : box.left,
		top: flipV ? height - box.top - box.height : box.top,
	};
}
