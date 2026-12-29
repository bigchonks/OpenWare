import type { JSX } from "solid-js";
import { points } from "./points.ts";

/** A whole picture, measured from the corner of its frame in points, and how the frame is mirrored. */
interface WholePicture {
	readonly picture: {
		readonly left: number;
		readonly top: number;
		readonly width: number;
		readonly height: number;
	};
	readonly flipH: boolean;
	readonly flipV: boolean;
}

/** Where the whole of a picture is drawn in its frame, mirrored with that, as CSS properties. */
export function wholePicturePlace({ picture, flipH, flipV }: WholePicture): JSX.CSSProperties {
	return {
		left: points(picture.left),
		top: points(picture.top),
		width: points(picture.width),
		height: points(picture.height),
		scale: `${flipH ? -1 : 1} ${flipV ? -1 : 1}`,
	};
}
