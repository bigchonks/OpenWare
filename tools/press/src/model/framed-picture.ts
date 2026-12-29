import type { TurnedFrame } from "../shared/turned-point.ts";
import { mirroredBox, type PictureBox, pictureBox } from "./picture-crop.ts";
import { frameOf, type SelectedObject } from "./selected-objects.ts";

/** A picture in its crop frame, as both show on the page. */
export interface FramedPicture {
	readonly frame: TurnedFrame;
	/** The whole picture, measured from the frame's corner. */
	readonly picture: PictureBox;
}

export function framedPicture(object: SelectedObject): FramedPicture {
	const { drawing, flipH, flipV } = object;
	const { width, height } = drawing;
	const picture = mirroredBox(pictureBox(drawing), { width, height, flipH, flipV });
	return { frame: frameOf(object), picture };
}
